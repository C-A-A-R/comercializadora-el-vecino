import datetime
import re
from dataclasses import dataclass, field
from typing import Any, Dict, Optional
from django.utils import timezone


_VIDEO_ID_PATTERN = re.compile(r'/video/(\d+)')


def normalize_username(username_or_url: Optional[str], default: str = 'elvecinocom011') -> str:
    """Normaliza un handle o URL de perfil de TikTok devolviendo el username sin '@'."""
    raw = (username_or_url or default or '').strip()
    if not raw:
        return default
    if 'tiktok.com' in raw:
        match = re.search(r'tiktok\.com/@([^/?#]+)', raw)
        if match:
            raw = match.group(1)
    return raw.lstrip('@').strip().lower() or default


def build_profile_url(username: str) -> str:
    """Construye la URL canónica del perfil público de TikTok."""
    clean = normalize_username(username)
    return f"https://www.tiktok.com/@{clean}"


def extract_video_id_from_url(url: str) -> str:
    """Extrae el ID numérico del video desde una URL estándar de TikTok."""
    if not url:
        return ''
    match = _VIDEO_ID_PATTERN.search(url)
    return match.group(1) if match else ''


def safe_int(value: Any, default: int = 0) -> int:
    """Convierte valores numéricos o strings de estadísticas de TikTok a entero no negativo."""
    if value is None or value == '':
        return default
    try:
        return max(0, int(float(value)))
    except (TypeError, ValueError):
        return default


def derive_timestamp_from_video_id(video_id: str) -> Optional[datetime.datetime]:
    """
    Extrae el timestamp de creación desde los 32 bits superiores de un ID Snowflake de TikTok
    cuando la extracción plana no incluye el campo timestamp.
    """
    raw = str(video_id or '').strip()
    if not raw.isdigit() or len(raw) < 18:
        return None
    try:
        unix_ts = int(raw) >> 32
        # Rango razonable para videos TikTok (2016 - 2050)
        if 1450000000 <= unix_ts <= 2550000000:
            return datetime.datetime.fromtimestamp(unix_ts, tz=datetime.timezone.utc)
    except (TypeError, ValueError, OSError, OverflowError):
        pass
    return None


def parse_tiktok_timestamp(
    value: Any,
    upload_date: Optional[str] = None,
    video_id: Optional[str] = None,
) -> Optional[datetime.datetime]:
    """
    Convierte un timestamp Unix (segundos o ms), fecha YYYYMMDD o ID Snowflake
    a datetime con zona horaria UTC.
    """
    if value is not None and value != '':
        try:
            ts = float(value)
            # Si viene en milisegundos (e.g. > 1e12), normalizar a segundos
            if ts > 1e12:
                ts /= 1000.0
            if ts > 0:
                return datetime.datetime.fromtimestamp(ts, tz=datetime.timezone.utc)
        except (TypeError, ValueError, OSError, OverflowError):
            pass

    if upload_date and len(str(upload_date)) == 8:
        try:
            dt = datetime.datetime.strptime(str(upload_date), '%Y%m%d')
            return timezone.make_aware(dt, datetime.timezone.utc)
        except ValueError:
            pass

    if video_id:
        return derive_timestamp_from_video_id(video_id)

    return None


def _derive_title(title: str, description: str, video_id: str) -> str:
    candidate = (title or '').strip()
    if not candidate and description:
        first_line = description.strip().splitlines()[0].strip()
        candidate = first_line
    if not candidate:
        candidate = f"Video TikTok {video_id}"
    return candidate[:497] + '...' if len(candidate) > 500 else candidate


@dataclass
class ScrapedTikTokVideo:
    """Representación normalizada de un video obtenido desde cualquier backend de scraping."""

    video_id: str
    account_username: str
    video_url: str
    author_handle: str = ''
    author_name: str = ''
    author_avatar_url: str = ''
    title: str = ''
    description: str = ''
    embed_url: str = ''
    thumbnail_url: str = ''
    dynamic_cover_url: str = ''
    play_url: str = ''
    duration: int = 0
    views_count: int = 0
    likes_count: int = 0
    comments_count: int = 0
    shares_count: int = 0
    saves_count: int = 0
    is_pinned: bool = False
    published_at: Optional[datetime.datetime] = None
    raw_metadata: Dict[str, Any] = field(default_factory=dict)

    def __post_init__(self):
        self.video_id = str(self.video_id).strip()
        self.account_username = normalize_username(self.account_username)
        if not self.author_handle:
            self.author_handle = f"@{self.account_username}"
        if not self.video_url and self.video_id:
            self.video_url = f"https://www.tiktok.com/@{self.account_username}/video/{self.video_id}"
        if not self.embed_url and self.video_id:
            self.embed_url = f"https://www.tiktok.com/embed/v2/{self.video_id}"
        self.title = _derive_title(self.title, self.description, self.video_id)

    def to_model_defaults(self) -> Dict[str, Any]:
        """Retorna el diccionario de campos listo para crear/actualizar TikTokVideo."""
        return {
            'account_username': self.account_username,
            'author_handle': self.author_handle,
            'author_name': self.author_name[:150],
            'author_avatar_url': self.author_avatar_url[:1000],
            'title': self.title[:500],
            'description': self.description,
            'video_url': self.video_url[:1000],
            'embed_url': self.embed_url[:1000],
            'thumbnail_url': self.thumbnail_url[:1500],
            'dynamic_cover_url': self.dynamic_cover_url[:1500],
            'play_url': self.play_url[:1500],
            'duration': max(0, int(self.duration or 0)),
            'views_count': max(0, int(self.views_count or 0)),
            'likes_count': max(0, int(self.likes_count or 0)),
            'comments_count': max(0, int(self.comments_count or 0)),
            'shares_count': max(0, int(self.shares_count or 0)),
            'saves_count': max(0, int(self.saves_count or 0)),
            'is_pinned': bool(self.is_pinned),
            'published_at': self.published_at,
            'scraped_at': timezone.now(),
            'raw_metadata': self.raw_metadata or {},
        }


def normalize_tiktok_item(raw_item: Dict[str, Any], username: str) -> Optional[ScrapedTikTokVideo]:
    """
    Normaliza un item proveniente del JSON web interno de TikTok
    (__UNIVERSAL_DATA_FOR_REHYDRATION__ / SIGI_STATE / /api/post/item_list/).
    """
    if not isinstance(raw_item, dict):
        return None

    video_id = str(raw_item.get('id') or raw_item.get('aweme_id') or '').strip()
    if not video_id:
        return None

    author = raw_item.get('author') if isinstance(raw_item.get('author'), dict) else {}
    author_username = normalize_username(author.get('uniqueId') or username, default=username)
    author_name = str(author.get('nickname') or '').strip()
    author_avatar = str(
        author.get('avatarLarger')
        or author.get('avatarMedium')
        or author.get('avatarThumb')
        or ''
    ).strip()

    video_info = raw_item.get('video') if isinstance(raw_item.get('video'), dict) else {}
    stats = raw_item.get('statsV2') or raw_item.get('stats') or {}
    if not isinstance(stats, dict):
        stats = {}

    desc = str(raw_item.get('desc') or '').strip()
    cover = str(
        video_info.get('originCover')
        or video_info.get('cover')
        or video_info.get('reflowCover')
        or ''
    ).strip()
    dynamic_cover = str(video_info.get('dynamicCover') or '').strip()
    play_url = str(video_info.get('playAddr') or video_info.get('downloadAddr') or '').strip()

    published_at = parse_tiktok_timestamp(raw_item.get('createTime'), video_id=video_id)
    canonical_url = f"https://www.tiktok.com/@{author_username}/video/{video_id}"

    return ScrapedTikTokVideo(
        video_id=video_id,
        account_username=normalize_username(username),
        author_handle=f"@{author_username}",
        author_name=author_name,
        author_avatar_url=author_avatar,
        title='',
        description=desc,
        video_url=canonical_url,
        embed_url=f"https://www.tiktok.com/embed/v2/{video_id}",
        thumbnail_url=cover,
        dynamic_cover_url=dynamic_cover,
        play_url=play_url,
        duration=safe_int(video_info.get('duration')),
        views_count=safe_int(stats.get('playCount')),
        likes_count=safe_int(stats.get('diggCount')),
        comments_count=safe_int(stats.get('commentCount')),
        shares_count=safe_int(stats.get('shareCount')),
        saves_count=safe_int(stats.get('collectCount')),
        is_pinned=bool(raw_item.get('isPinnedItem') or raw_item.get('is_top') or False),
        published_at=published_at,
        raw_metadata={
            'id': video_id,
            'createTime': raw_item.get('createTime'),
            'isPinnedItem': bool(raw_item.get('isPinnedItem', False)),
        },
    )


def normalize_ytdlp_entry(entry: Dict[str, Any], username: str) -> Optional[ScrapedTikTokVideo]:
    """Normaliza una entrada retornada por yt-dlp (modo flat o completo)."""
    if not isinstance(entry, dict):
        return None

    raw_url = str(entry.get('webpage_url') or entry.get('url') or '').strip()
    video_id = str(entry.get('id') or extract_video_id_from_url(raw_url) or '').strip()
    if not video_id:
        return None

    clean_user = normalize_username(username)
    author_username = normalize_username(
        entry.get('uploader') or entry.get('channel') or entry.get('uploader_id') or clean_user,
        default=clean_user,
    )
    canonical_url = (
        raw_url
        if raw_url.startswith('http') and '/video/' in raw_url
        else f"https://www.tiktok.com/@{author_username}/video/{video_id}"
    )

    thumbnail = str(entry.get('thumbnail') or '').strip()
    if not thumbnail and isinstance(entry.get('thumbnails'), list) and entry['thumbnails']:
        last_thumb = entry['thumbnails'][-1]
        if isinstance(last_thumb, dict):
            thumbnail = str(last_thumb.get('url') or '').strip()

    description = str(entry.get('description') or entry.get('title') or '').strip()
    title = str(entry.get('title') or '').strip()
    published_at = parse_tiktok_timestamp(
        entry.get('timestamp') or entry.get('release_timestamp'),
        upload_date=entry.get('upload_date'),
        video_id=video_id,
    )

    return ScrapedTikTokVideo(
        video_id=video_id,
        account_username=clean_user,
        author_handle=f"@{author_username}",
        author_name=str(entry.get('creator') or entry.get('uploader') or '').strip(),
        author_avatar_url='',
        title=title,
        description=description,
        video_url=canonical_url,
        embed_url=f"https://www.tiktok.com/embed/v2/{video_id}",
        thumbnail_url=thumbnail,
        dynamic_cover_url='',
        play_url='',
        duration=safe_int(entry.get('duration')),
        views_count=safe_int(entry.get('view_count')),
        likes_count=safe_int(entry.get('like_count')),
        comments_count=safe_int(entry.get('comment_count')),
        shares_count=safe_int(entry.get('repost_count') or entry.get('share_count')),
        saves_count=safe_int(entry.get('save_count')),
        is_pinned=bool(entry.get('isPinnedItem') or False),
        published_at=published_at,
        raw_metadata={
            'id': video_id,
            'timestamp': entry.get('timestamp'),
            'upload_date': entry.get('upload_date'),
            'extractor': entry.get('ie_key') or entry.get('extractor') or 'yt_dlp',
        },
    )
