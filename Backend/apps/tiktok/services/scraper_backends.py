import json
import logging
import re
import urllib.parse
from abc import ABC, abstractmethod
from typing import Any, Dict, Iterator, List, Optional, Tuple

from apps.tiktok.services.exceptions import (
    TikTokAccountBlockedError,
    TikTokScraperError,
)
from apps.tiktok.services.http_client import (
    DEFAULT_USER_AGENT,
    build_cookie_opener,
    get_scraper_timeout,
    http_get_text,
)
from apps.tiktok.services.schemas import (
    ScrapedTikTokVideo,
    normalize_tiktok_item,
    normalize_username,
    normalize_ytdlp_entry,
)

logger = logging.getLogger(__name__)

_REHYDRATION_REGEX = re.compile(
    r'<script[^>]+id=["\']__UNIVERSAL_DATA_FOR_REHYDRATION__["\'][^>]*>(.*?)</script>',
    re.DOTALL | re.IGNORECASE,
)
_SIGI_REGEX = re.compile(
    r'<script[^>]+id=["\']SIGI_STATE["\'][^>]*>(.*?)</script>',
    re.DOTALL | re.IGNORECASE,
)


class BaseTikTokScraperBackend(ABC):
    """Interfaz base para estrategias modulares de scraping de cuentas TikTok."""

    strategy_name: str = 'base'

    @classmethod
    def is_available(cls) -> bool:
        return True

    @abstractmethod
    def iter_profile_videos(self, profile_url: str, username: str) -> Iterator[ScrapedTikTokVideo]:
        """
        Generador perezoso que produce videos del más reciente al más antiguo.
        Permite detener el scraping de forma temprana sin solicitar páginas adicionales.
        """
        raise NotImplementedError

    def enrich_video(self, video: ScrapedTikTokVideo) -> ScrapedTikTokVideo:
        """
        Completa metadatos faltantes (título/descripción, miniatura, nombre y avatar del autor)
        únicamente para videos nuevos inspeccionando la página del video y/o oEmbed.
        """
        has_real_title = bool(video.title) and not video.title.startswith('Video TikTok ')
        has_display_author = bool(video.author_name) and video.author_name != video.account_username
        if video.thumbnail_url and has_display_author and video.author_avatar_url and has_real_title and video.description:
            return video

        # 1. Intentar extraer detalles ricos desde __UNIVERSAL_DATA_FOR_REHYDRATION__ del video
        try:
            page_status, page_body = http_get_text(
                video.video_url,
                headers={
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                    'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
                },
                timeout=min(10, get_scraper_timeout()),
            )
            if page_status == 200 and page_body:
                match = _REHYDRATION_REGEX.search(page_body)
                if match:
                    payload = json.loads(match.group(1))
                    item_struct = (
                        payload.get('__DEFAULT_SCOPE__', {})
                        .get('webapp.video-detail', {})
                        .get('itemInfo', {})
                        .get('itemStruct')
                    )
                    if isinstance(item_struct, dict) and item_struct:
                        enriched = normalize_tiktok_item(item_struct, video.account_username)
                        if enriched:
                            if not video.thumbnail_url and enriched.thumbnail_url:
                                video.thumbnail_url = enriched.thumbnail_url
                            if not video.dynamic_cover_url and enriched.dynamic_cover_url:
                                video.dynamic_cover_url = enriched.dynamic_cover_url
                            if enriched.author_name and not has_display_author:
                                video.author_name = enriched.author_name
                            if not video.author_avatar_url and enriched.author_avatar_url:
                                video.author_avatar_url = enriched.author_avatar_url
                            if not video.description and enriched.description:
                                video.description = enriched.description
                            if not has_real_title and enriched.title and not enriched.title.startswith('Video TikTok '):
                                video.title = enriched.title
                            if enriched.saves_count and not video.saves_count:
                                video.saves_count = enriched.saves_count
                            return video
        except Exception as exc:
            logger.debug('[TikTokScraper] Enriquecimiento HTML omitido para %s: %s', video.video_id, exc)

        # 2. Respaldo ligero vía oEmbed
        oembed_url = (
            'https://www.tiktok.com/oembed?'
            + urllib.parse.urlencode({'url': video.video_url})
        )
        try:
            status_code, body = http_get_text(
                oembed_url,
                headers={'Accept': 'application/json'},
                timeout=min(10, get_scraper_timeout()),
            )
            if status_code == 200 and body:
                data = json.loads(body)
                if not video.thumbnail_url and data.get('thumbnail_url'):
                    video.thumbnail_url = str(data['thumbnail_url']).strip()
                if data.get('author_name') and not has_display_author:
                    video.author_name = str(data['author_name']).strip()
                if data.get('title'):
                    title_str = str(data['title']).strip()
                    if not video.description:
                        video.description = title_str
                    if not has_real_title:
                        video.title = title_str[:497] + '...' if len(title_str) > 500 else title_str
        except Exception as exc:
            logger.debug('[TikTokScraper] Enriquecimiento oEmbed omitido para %s: %s', video.video_id, exc)
        return video


class HttpRehydrationTikTokBackend(BaseTikTokScraperBackend):
    """
    Backend HTTP ligero basado en extracción del JSON de rehidratación HTML
    (__UNIVERSAL_DATA_FOR_REHYDRATION__ / SIGI_STATE) y paginación perezosa
    contra /api/post/item_list/.
    """

    strategy_name = 'http_rehydration'

    def __init__(self, timeout: Optional[int] = None):
        self.timeout = timeout or get_scraper_timeout()
        self._opener = build_cookie_opener()

    def _get_headers(self, referer: str = 'https://www.tiktok.com/') -> Dict[str, str]:
        return {
            'User-Agent': DEFAULT_USER_AGENT,
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
            'Referer': referer,
        }

    def _fetch_text(self, url: str, headers: Dict[str, str]) -> Tuple[int, str]:
        return http_get_text(
            url,
            headers=headers,
            timeout=self.timeout,
            opener=self._opener,
            raise_on_transient_status=True,
        )

    @staticmethod
    def _extract_embedded_json(html_text: str) -> Tuple[Optional[Dict[str, Any]], str]:
        match = _REHYDRATION_REGEX.search(html_text)
        if match:
            try:
                return json.loads(match.group(1)), 'universal'
            except json.JSONDecodeError:
                pass

        sigi_match = _SIGI_REGEX.search(html_text)
        if sigi_match:
            try:
                return json.loads(sigi_match.group(1)), 'sigi'
            except json.JSONDecodeError:
                pass

        return None, ''

    @staticmethod
    def _parse_embedded_profile(
        payload: Dict[str, Any],
        source_kind: str,
        username: str,
    ) -> Tuple[str, List[ScrapedTikTokVideo], int, str]:
        sec_uid = ''
        cursor = '0'
        expected_video_count = 0
        videos: List[ScrapedTikTokVideo] = []

        if source_kind == 'universal':
            scope = payload.get('__DEFAULT_SCOPE__', {})
            user_detail = scope.get('webapp.user-detail', {})
            user_info = user_detail.get('userInfo', {})
            user_obj = user_info.get('user', {})
            stats_obj = user_info.get('stats', {})
            sec_uid = str(user_obj.get('secUid') or '').strip()
            expected_video_count = int(stats_obj.get('videoCount') or 0)

            raw_items = user_detail.get('itemList') or []
            if not raw_items and isinstance(scope.get('webapp.video-detail'), dict):
                item_struct = scope['webapp.video-detail'].get('itemInfo', {}).get('itemStruct')
                if item_struct:
                    raw_items = [item_struct]

            for item in raw_items:
                normalized = normalize_tiktok_item(item, username)
                if normalized:
                    videos.append(normalized)

        elif source_kind == 'sigi':
            user_module = payload.get('UserModule', {}).get('users', {})
            for user_obj in user_module.values():
                if isinstance(user_obj, dict) and user_obj.get('secUid'):
                    sec_uid = str(user_obj['secUid']).strip()
                    break

            stats_module = payload.get('UserModule', {}).get('stats', {})
            for stats_obj in stats_module.values():
                if isinstance(stats_obj, dict) and stats_obj.get('videoCount'):
                    expected_video_count = int(stats_obj['videoCount'])
                    break

            item_module = payload.get('ItemModule', {})
            item_list_ids = (
                payload.get('ItemList', {}).get('user-post', {}).get('list')
                or list(item_module.keys())
            )
            for vid in item_list_ids:
                item = item_module.get(str(vid))
                normalized = normalize_tiktok_item(item, username)
                if normalized:
                    videos.append(normalized)

            cursor = str(payload.get('ItemList', {}).get('user-post', {}).get('cursor') or '0')

        return sec_uid, videos, expected_video_count, cursor

    def _fetch_item_list_page(
        self,
        sec_uid: str,
        cursor: str,
        username: str,
    ) -> Tuple[List[ScrapedTikTokVideo], bool, str]:
        params = urllib.parse.urlencode({
            'aid': '1988',
            'app_name': 'tiktok_web',
            'device_platform': 'web_pc',
            'count': '35',
            'secUid': sec_uid,
            'cursor': str(cursor or '0'),
        })
        api_url = f"https://www.tiktok.com/api/post/item_list/?{params}"
        headers = {
            'User-Agent': DEFAULT_USER_AGENT,
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
            'Referer': f"https://www.tiktok.com/@{normalize_username(username)}",
        }
        status_code, body = self._fetch_text(api_url, headers)
        if status_code != 200 or not body.strip():
            raise TikTokAccountBlockedError(
                f"TikTok /api/post/item_list/ no retornó datos válidos (HTTP {status_code})."
            )

        try:
            data = json.loads(body)
        except json.JSONDecodeError as exc:
            raise TikTokAccountBlockedError(
                f"Respuesta no JSON desde /api/post/item_list/: {exc}"
            ) from exc

        raw_items = data.get('itemList') or []
        videos = []
        for item in raw_items:
            normalized = normalize_tiktok_item(item, username)
            if normalized:
                videos.append(normalized)

        has_more = bool(data.get('hasMore'))
        next_cursor = str(data.get('cursor') or '')
        return videos, has_more, next_cursor

    def iter_profile_videos(self, profile_url: str, username: str) -> Iterator[ScrapedTikTokVideo]:
        clean_user = normalize_username(username)
        status_code, html_text = self._fetch_text(profile_url, self._get_headers())
        if status_code != 200:
            raise TikTokAccountBlockedError(
                f"No se pudo cargar el perfil {profile_url} (HTTP {status_code})."
            )

        payload, source_kind = self._extract_embedded_json(html_text)
        if payload is None:
            raise TikTokAccountBlockedError(
                "No se encontró __UNIVERSAL_DATA_FOR_REHYDRATION__ ni SIGI_STATE en la respuesta de TikTok."
            )

        sec_uid, initial_videos, expected_count, cursor = self._parse_embedded_profile(
            payload, source_kind, clean_user
        )

        yielded_ids = set()
        for video in initial_videos:
            if video.video_id not in yielded_ids:
                yielded_ids.add(video.video_id)
                yield video

        if not sec_uid:
            if not yielded_ids and expected_count > 0:
                raise TikTokAccountBlockedError(
                    "El perfil reporta videos pero TikTok ocultó el secUid e itemList."
                )
            return

        # Paginación perezosa contra item_list solo si el consumidor continúa iterando
        current_cursor = cursor if initial_videos and cursor != '0' else '0'
        max_pages = 100
        pages = 0
        while pages < max_pages:
            pages += 1
            page_videos, has_more, next_cursor = self._fetch_item_list_page(
                sec_uid=sec_uid,
                cursor=current_cursor,
                username=clean_user,
            )

            if not page_videos:
                if not yielded_ids and expected_count > 0:
                    raise TikTokAccountBlockedError(
                        "TikTok devolvió una lista vacía para un perfil con videos (posible bloqueo anti-bot)."
                    )
                break

            new_in_page = 0
            for video in page_videos:
                if video.video_id not in yielded_ids:
                    yielded_ids.add(video.video_id)
                    new_in_page += 1
                    yield video

            if not has_more or not next_cursor or next_cursor == current_cursor or new_in_page == 0:
                break
            current_cursor = next_cursor


class YtDlpTikTokBackend(BaseTikTokScraperBackend):
    """
    Backend basado en yt-dlp con lazy_playlist=True y extract_flat='in_playlist'.
    Cuando curl_cffi está disponible, utiliza suplantación TLS de navegador automáticamente.
    Al consumir el generador perezosamente, un `break` detiene la descarga de páginas siguientes.
    """

    strategy_name = 'yt_dlp'

    def __init__(self, timeout: Optional[int] = None):
        self.timeout = timeout or get_scraper_timeout()

    @classmethod
    def is_available(cls) -> bool:
        try:
            import yt_dlp  # noqa: F401
            return True
        except ImportError:
            return False

    def _build_options(self) -> Dict[str, Any]:
        opts: Dict[str, Any] = {
            'extract_flat': 'in_playlist',
            'lazy_playlist': True,
            'skip_download': True,
            'quiet': True,
            'no_warnings': True,
            'ignoreerrors': True,
            'socket_timeout': self.timeout,
        }
        try:
            import curl_cffi  # noqa: F401
            from yt_dlp.networking.impersonate import ImpersonateTarget  # type: ignore

            opts['impersonate'] = ImpersonateTarget.from_str('chrome')
        except Exception:
            pass
        return opts

    def iter_profile_videos(self, profile_url: str, username: str) -> Iterator[ScrapedTikTokVideo]:
        if not self.is_available():
            raise TikTokScraperError("yt-dlp no está instalado en el entorno.")

        import yt_dlp  # type: ignore

        clean_user = normalize_username(username)
        ydl_opts = self._build_options()

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(profile_url, download=False)
                if not info:
                    raise TikTokAccountBlockedError(
                        f"yt-dlp no obtuvo información del perfil {profile_url}."
                    )
                entries = info.get('entries')
                if entries is None:
                    return

                yielded_ids = set()
                for entry in entries:
                    normalized = normalize_ytdlp_entry(entry, clean_user)
                    if normalized and normalized.video_id not in yielded_ids:
                        yielded_ids.add(normalized.video_id)
                        yield normalized
        except TikTokScraperError:
            raise
        except Exception as exc:
            raise TikTokScraperError(f"Error ejecutando yt-dlp sobre {profile_url}: {exc}") from exc


class CompositeTikTokBackend(BaseTikTokScraperBackend):
    """
    Orquesta múltiples backends de scraping en orden de prioridad.
    Si un backend falla antes de producir resultados, intenta automáticamente con el siguiente.
    """

    strategy_name = 'composite'

    def __init__(self, backends: Optional[List[BaseTikTokScraperBackend]] = None):
        if backends is not None:
            self.backends = backends
        else:
            candidates: List[BaseTikTokScraperBackend] = []
            if YtDlpTikTokBackend.is_available():
                candidates.append(YtDlpTikTokBackend())
            candidates.append(HttpRehydrationTikTokBackend())
            self.backends = candidates
        self.active_strategy: str = ''
        self.active_backend: Optional[BaseTikTokScraperBackend] = None

    def iter_profile_videos(self, profile_url: str, username: str) -> Iterator[ScrapedTikTokVideo]:
        errors: List[str] = []

        for backend in self.backends:
            if not backend.is_available():
                continue

            yielded_any = False
            try:
                iterator = backend.iter_profile_videos(profile_url, username)
                self.active_strategy = backend.strategy_name
                self.active_backend = backend
                for video in iterator:
                    yielded_any = True
                    yield video
                return
            except Exception as exc:
                logger.warning(
                    "[CompositeTikTokBackend] Backend '%s' falló para @%s: %s",
                    backend.strategy_name,
                    username,
                    exc,
                )
                errors.append(f"{backend.strategy_name}: {exc}")
                if yielded_any:
                    raise

        raise TikTokScraperError(
            "Todos los backends de scraping de TikTok fallaron: " + " | ".join(errors)
        )

    def enrich_video(self, video: ScrapedTikTokVideo) -> ScrapedTikTokVideo:
        if self.active_backend is not None:
            return self.active_backend.enrich_video(video)
        return super().enrich_video(video)
