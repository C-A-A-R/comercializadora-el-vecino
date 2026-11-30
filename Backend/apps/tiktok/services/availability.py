import json
import logging
import re
import urllib.parse
from dataclasses import dataclass, field
from typing import Any, Dict, Optional

from django.utils import timezone

from apps.tiktok.models import TikTokVideo
from apps.tiktok.services.exceptions import TikTokTransientError, TikTokVideoUnavailableError
from apps.tiktok.services.http_client import get_scraper_timeout, http_get_text
from apps.tiktok.services.schemas import normalize_tiktok_item

logger = logging.getLogger(__name__)

_CANONICAL_VIDEO_URL_RE = re.compile(r'tiktok\.com/.+/video/\d+', re.IGNORECASE)
_REHYDRATION_RE = re.compile(
    r'<script[^>]+id=["\']__UNIVERSAL_DATA_FOR_REHYDRATION__["\'][^>]*>(.*?)</script>',
    re.DOTALL | re.IGNORECASE,
)

# Códigos de TikTok que indican de forma definitiva que el video dejó de existir o es inaccesible
_DEFINITIVE_UNAVAILABLE_STATUS_CODES = {
    10204,  # item doesn't exist
    10215,  # private / unavailable
    10216,  # status review / deleted
    10221,  # video unavailable
    10222,  # account private / unavailable
    10231,  # region / deleted
}
_UNAVAILABLE_MSG_KEYWORDS = (
    "doesn't exist",
    'does not exist',
    'not found',
    'unavailable',
    'deleted',
    'removed',
    'private',
)


@dataclass
class AvailabilityCheckResult:
    """
    Resultado de verificar si un video sigue disponible en TikTok.
    - is_available=True: Video activo y accesible.
    - is_available=False: Video definitivamente eliminado, privado o inexistente.
    - is_available=None: Error transitorio de red, CAPTCHA o rate limit (no borra el registro).
    """

    is_available: Optional[bool]
    reason: str
    status_code: Optional[int] = None
    metadata: Dict[str, Any] = field(default_factory=dict)


class TikTokAvailabilityChecker:
    """
    Verifica si un video guardado en BD sigue existiendo en TikTok.
    Inspecciona el estado `webapp.video-detail` de la página del video (capaz de detectar
    `statusCode=10204 / item doesn't exist`) y usa oEmbed como respaldo.
    Diferencia bajas definitivas de errores transitorios para proteger la integridad de la BD.
    """

    def __init__(self, timeout: Optional[int] = None):
        self.timeout = int(timeout or get_scraper_timeout(15))

    def _http_get(self, url: str, accept: str = 'text/html,application/json') -> Dict[str, Any]:
        status_code, body = http_get_text(
            url,
            headers={
                'Accept': accept,
                'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8',
            },
            timeout=self.timeout,
            raise_on_transient_status=False,
        )
        return {'status': status_code, 'body': body}

    @staticmethod
    def _parse_video_detail_from_html(html_text: str) -> Optional[Dict[str, Any]]:
        match = _REHYDRATION_RE.search(html_text or '')
        if not match:
            return None
        try:
            payload = json.loads(match.group(1))
        except json.JSONDecodeError:
            return None
        scope = payload.get('__DEFAULT_SCOPE__', {})
        detail = scope.get('webapp.video-detail')
        return detail if isinstance(detail, dict) else None

    def _check_via_oembed(self, video_url: str) -> AvailabilityCheckResult:
        oembed_url = 'https://www.tiktok.com/oembed?' + urllib.parse.urlencode({'url': video_url})
        response = self._http_get(oembed_url, accept='application/json')
        status_code = response['status']
        body_text = response.get('body', '')

        if status_code == 404:
            return AvailabilityCheckResult(
                is_available=False,
                reason='tiktok_404_not_found',
                status_code=404,
            )

        if status_code == 400:
            if _CANONICAL_VIDEO_URL_RE.search(video_url):
                return AvailabilityCheckResult(
                    is_available=False,
                    reason='tiktok_oembed_400_unavailable',
                    status_code=400,
                )
            return AvailabilityCheckResult(
                is_available=None,
                reason='invalid_video_url_format',
                status_code=400,
            )

        if status_code in (403, 429) or status_code >= 500:
            return AvailabilityCheckResult(
                is_available=None,
                reason=f'transient_http_{status_code}',
                status_code=status_code,
            )

        if status_code == 200:
            try:
                payload = json.loads(body_text or '{}')
            except json.JSONDecodeError:
                return AvailabilityCheckResult(
                    is_available=None,
                    reason='invalid_oembed_json',
                    status_code=200,
                )

            if not isinstance(payload, dict) or (
                not payload.get('title') and not payload.get('html') and not payload.get('author_name')
            ):
                return AvailabilityCheckResult(
                    is_available=False,
                    reason='tiktok_oembed_empty_payload',
                    status_code=200,
                    metadata=payload if isinstance(payload, dict) else {},
                )

            return AvailabilityCheckResult(
                is_available=True,
                reason='ok_oembed',
                status_code=200,
                metadata=payload,
            )

        return AvailabilityCheckResult(
            is_available=None,
            reason=f'unexpected_http_{status_code}',
            status_code=status_code,
        )

    def check_video(self, video_url: str, video_id: Optional[str] = None) -> AvailabilityCheckResult:
        if not video_url:
            return AvailabilityCheckResult(
                is_available=False,
                reason='missing_video_url',
                status_code=None,
            )

        try:
            page_resp = self._http_get(video_url)
        except TikTokTransientError as exc:
            return AvailabilityCheckResult(
                is_available=None,
                reason=f'transient_network_error: {exc}',
                status_code=None,
            )

        status_code = page_resp['status']
        body_text = page_resp.get('body', '')

        if status_code == 404:
            return AvailabilityCheckResult(
                is_available=False,
                reason='tiktok_404_not_found',
                status_code=404,
            )

        if status_code == 400 and _CANONICAL_VIDEO_URL_RE.search(video_url):
            return AvailabilityCheckResult(
                is_available=False,
                reason='tiktok_400_unavailable',
                status_code=400,
            )

        if status_code in (403, 429) or status_code >= 500:
            return AvailabilityCheckResult(
                is_available=None,
                reason=f'transient_http_{status_code}',
                status_code=status_code,
            )

        if status_code == 200:
            # 1. Intentar leer JSON de página web (__UNIVERSAL_DATA_FOR_REHYDRATION__)
            detail = self._parse_video_detail_from_html(body_text)
            if detail is not None:
                tt_status = detail.get('statusCode')
                tt_msg = str(detail.get('statusMsg') or '').strip()
                item_struct = (detail.get('itemInfo') or {}).get('itemStruct')

                if tt_status == 0 and isinstance(item_struct, dict) and item_struct:
                    return AvailabilityCheckResult(
                        is_available=True,
                        reason='ok',
                        status_code=200,
                        metadata={'itemStruct': item_struct},
                    )

                msg_lower = tt_msg.lower()
                is_definitive_msg = any(kw in msg_lower for kw in _UNAVAILABLE_MSG_KEYWORDS)
                if tt_status in _DEFINITIVE_UNAVAILABLE_STATUS_CODES or (
                    not item_struct and (is_definitive_msg or (tt_status not in (None, 0) and tt_msg))
                ):
                    reason = f"tiktok_status_{tt_status}" + (f": {tt_msg}" if tt_msg else '')
                    return AvailabilityCheckResult(
                        is_available=False,
                        reason=reason[:255],
                        status_code=200,
                        metadata={'statusCode': tt_status, 'statusMsg': tt_msg},
                    )

            # 2. Si el body es JSON (ej. mock o respuesta directa de oEmbed) o falta rehidratación
            stripped = body_text.strip()
            if stripped.startswith('{'):
                try:
                    payload = json.loads(stripped)
                    if isinstance(payload, dict):
                        if not payload.get('title') and not payload.get('html') and not payload.get('author_name'):
                            return AvailabilityCheckResult(
                                is_available=False,
                                reason='tiktok_oembed_empty_payload',
                                status_code=200,
                                metadata=payload,
                            )
                        return AvailabilityCheckResult(
                            is_available=True,
                            reason='ok',
                            status_code=200,
                            metadata=payload,
                        )
                except json.JSONDecodeError:
                    pass

            # 3. Respaldo con oEmbed cuando el HTML vino sin rehidratación (ej. reto JS)
            try:
                return self._check_via_oembed(video_url)
            except TikTokTransientError as exc:
                return AvailabilityCheckResult(
                    is_available=None,
                    reason=f'transient_network_error: {exc}',
                    status_code=None,
                )

        return AvailabilityCheckResult(
            is_available=None,
            reason=f'unexpected_http_{status_code}',
            status_code=status_code,
        )

    def verify_and_update_video(
        self,
        video: TikTokVideo,
        raise_on_unavailable: bool = False,
        raise_on_transient: bool = False,
    ) -> Dict[str, Any]:
        """
        Verifica un registro TikTokVideo contra TikTok.
        - Si TikTok confirma que dejó de existir, realiza el borrado lógico en la BD.
        - Si sigue activo y devuelve metadatos frescos, actualiza thumbnail/autor/estadísticas.
        """
        result = self.check_video(video.video_url, video_id=video.video_id)

        if result.is_available is False:
            video.mark_unavailable(reason=result.reason, increment_report=False)
            logger.info(
                "[TikTokAvailability] Video %s eliminado lógicamente (%s).",
                video.video_id,
                result.reason,
            )
            if raise_on_unavailable:
                raise TikTokVideoUnavailableError(
                    message=f"El video {video.video_id} dejó de existir en TikTok ({result.reason}).",
                    reason=result.reason,
                )
            return {
                'id': video.id,
                'video_id': video.video_id,
                'is_available': False,
                'deleted': True,
                'is_deleted': True,
                'reason': result.reason,
                'status_code': result.status_code,
            }

        if result.is_available is True:
            video.last_verified_at = timezone.now()
            update_fields = ['last_verified_at', 'updated_at']

            item_struct = result.metadata.get('itemStruct') if result.metadata else None
            if isinstance(item_struct, dict):
                normalized = normalize_tiktok_item(item_struct, video.account_username)
                if normalized:
                    if normalized.thumbnail_url and normalized.thumbnail_url != video.thumbnail_url:
                        video.thumbnail_url = normalized.thumbnail_url[:1500]
                        update_fields.append('thumbnail_url')
                    if normalized.author_name and normalized.author_name != video.author_name:
                        video.author_name = normalized.author_name[:150]
                        update_fields.append('author_name')
                    if normalized.author_avatar_url and normalized.author_avatar_url != video.author_avatar_url:
                        video.author_avatar_url = normalized.author_avatar_url[:1000]
                        update_fields.append('author_avatar_url')
                    if normalized.description and not video.description:
                        video.description = normalized.description
                        update_fields.append('description')
                    if normalized.views_count:
                        video.views_count = max(video.views_count, normalized.views_count)
                        update_fields.append('views_count')
            elif result.metadata:
                fresh_thumb = str(result.metadata.get('thumbnail_url') or '').strip()
                if fresh_thumb and fresh_thumb != video.thumbnail_url:
                    video.thumbnail_url = fresh_thumb[:1500]
                    update_fields.append('thumbnail_url')
                fresh_author = str(result.metadata.get('author_name') or '').strip()
                if fresh_author and (not video.author_name or video.author_name == video.account_username):
                    video.author_name = fresh_author[:150]
                    update_fields.append('author_name')

            video.save(update_fields=list(dict.fromkeys(update_fields)))
            return {
                'id': video.id,
                'video_id': video.video_id,
                'is_available': True,
                'deleted': False,
                'is_deleted': False,
                'thumbnail_url': video.thumbnail_url,
                'reason': result.reason,
                'status_code': result.status_code,
            }

        if raise_on_transient:
            raise TikTokTransientError(
                f"No se pudo confirmar disponibilidad para {video.video_id}: {result.reason}"
            )
        return {
            'id': video.id,
            'video_id': video.video_id,
            'is_available': None,
            'deleted': False,
            'is_deleted': False,
            'reason': result.reason,
            'status_code': result.status_code,
        }
