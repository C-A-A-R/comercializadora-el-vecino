import datetime
import logging
import threading
from typing import Any, Dict, List, Optional
from django_settings_env import Env


from django.conf import settings
from django.utils import timezone

from apps.tiktok.models import TikTokScrapeRun, TikTokVideo
from apps.tiktok.services.availability import TikTokAvailabilityChecker
from apps.tiktok.services.exceptions import TikTokScraperError
from apps.tiktok.services.schemas import build_profile_url, normalize_username
from apps.tiktok.services.scraper_backends import (
    BaseTikTokScraperBackend,
    CompositeTikTokBackend,
)

logger = logging.getLogger(__name__)

_sync_lock = threading.Lock()

env = Env()


def get_default_tiktok_username() -> str:
    configured_user = env('TIKTOK_ACCOUNT_USERNAME', 'elvecinocom011')
    if configured_user:
        return normalize_username(configured_user)
    return 'elvecinocom011'


def get_default_tiktok_profile_url(username: Optional[str] = None) -> str:
    return build_profile_url(username or get_default_tiktok_username())


def _cleanup_stale_running_runs(username: str, stale_minutes: int = 30) -> None:
    cutoff = timezone.now() - datetime.timedelta(minutes=stale_minutes)
    TikTokScrapeRun.objects.filter(
        account_username=username,
        status=TikTokScrapeRun.STATUS_RUNNING,
        started_at__lt=cutoff,
        is_deleted=False,
    ).update(
        status=TikTokScrapeRun.STATUS_FAILED,
        finished_at=timezone.now(),
        error_message='Ejecución marcada como fallida por expiración de tiempo (proceso interrumpido).',
    )


def verify_stored_videos(
    username: Optional[str] = None,
    video_ids: Optional[List[str]] = None,
    limit: Optional[int] = None,
    checker: Optional[TikTokAvailabilityChecker] = None,
) -> Dict[str, Any]:
    """
    Verifica contra TikTok si los videos almacenados en BD siguen existiendo.
    Los videos que arrojen error definitivo de inexistencia se eliminan lógicamente.
    """
    clean_user = normalize_username(username or get_default_tiktok_username())
    availability_checker = checker or TikTokAvailabilityChecker()

    qs = TikTokVideo.objects.filter(account_username=clean_user, is_deleted=False).order_by(
        'last_verified_at', '-published_at'
    )
    if video_ids:
        qs = qs.filter(video_id__in=[str(v).strip() for v in video_ids])
    if limit is not None and limit > 0:
        qs = qs[:limit]

    checked_count = 0
    deleted_count = 0
    available_count = 0
    inconclusive_count = 0
    deleted_video_ids: List[str] = []

    for video in qs:
        checked_count += 1
        outcome = availability_checker.verify_and_update_video(video)
        if outcome['deleted']:
            deleted_count += 1
            deleted_video_ids.append(video.video_id)
        elif outcome['is_available'] is True:
            available_count += 1
        else:
            inconclusive_count += 1

    return {
        'account_username': clean_user,
        'checked_count': checked_count,
        'available_count': available_count,
        'deleted_count': deleted_count,
        'inconclusive_count': inconclusive_count,
        'deleted_video_ids': deleted_video_ids,
    }


def sync_tiktok_videos(
    username: Optional[str] = None,
    profile_url: Optional[str] = None,
    trigger_type: str = TikTokScrapeRun.TRIGGER_MANUAL,
    full_sync: bool = False,
    verify_deleted: bool = False,
    max_videos: Optional[int] = None,
    backend: Optional[BaseTikTokScraperBackend] = None,
    checker: Optional[TikTokAvailabilityChecker] = None,
) -> Dict[str, Any]:
    """
    Ejecuta el scraper incremental de TikTok para la cuenta configurada.

    Comportamiento de optimización:
    - Consume el feed del perfil de forma perezosa (del video más reciente al más antiguo).
    - Guarda en BD únicamente los videos nuevos.
    - Si encuentra un video no fijado que ya existe en BD (y full_sync=False), detiene
      el scraping inmediatamente sin recorrer el resto de la cuenta.
    - Los videos fijados (is_pinned=True) ya existentes no disparan el corte temprano
      para evitar omitir publicaciones nuevas ubicadas debajo de los pines.
    """
    clean_user = normalize_username(username or get_default_tiktok_username())
    target_url = profile_url or (
        get_default_tiktok_profile_url(clean_user)
        if username is None
        else build_profile_url(clean_user)
    )

    if not _sync_lock.acquire(blocking=False):
        return {
            'status': 'already_running',
            'account_username': clean_user,
            'profile_url': target_url,
            'detail': 'Ya existe una sincronización de TikTok en progreso.',
        }

    run: Optional[TikTokScrapeRun] = None
    try:
        _cleanup_stale_running_runs(clean_user)

        scraper = backend or CompositeTikTokBackend()
        run = TikTokScrapeRun.objects.create(
            account_username=clean_user,
            profile_url=target_url,
            trigger_type=trigger_type,
            status=TikTokScrapeRun.STATUS_RUNNING,
            scraper_strategy=getattr(scraper, 'strategy_name', 'custom'),
        )

        # Incluir también eliminados lógicamente para no reinsertar videos borrados manualmente.
        existing_ids = set(
            TikTokVideo.all_objects.filter(account_username=clean_user).values_list('video_id', flat=True)
        )
        active_videos = {
            v.video_id: v
            for v in TikTokVideo.objects.filter(account_username=clean_user, is_deleted=False)
        }

        inspected = 0
        new_count = 0
        existing_skipped = 0
        stopped_early = False
        stopped_at_video_id = ''
        newest_video_id = ''
        newest_published_at = None
        new_video_ids: List[str] = []

        for scraped in scraper.iter_profile_videos(target_url, clean_user):
            inspected += 1

            if not newest_video_id and not scraped.is_pinned:
                newest_video_id = scraped.video_id
                newest_published_at = scraped.published_at

            if scraped.video_id in existing_ids:
                existing_skipped += 1

                # Refrescar métricas si el video sigue activo en catálogo
                active_obj = active_videos.get(scraped.video_id)
                if active_obj is not None:
                    active_obj.views_count = max(active_obj.views_count, scraped.views_count)
                    active_obj.likes_count = scraped.likes_count or active_obj.likes_count
                    active_obj.comments_count = scraped.comments_count or active_obj.comments_count
                    active_obj.shares_count = scraped.shares_count or active_obj.shares_count
                    active_obj.saves_count = scraped.saves_count or active_obj.saves_count
                    active_obj.is_pinned = scraped.is_pinned
                    active_obj.scraped_at = timezone.now()
                    if not active_obj.thumbnail_url and scraped.thumbnail_url:
                        active_obj.thumbnail_url = scraped.thumbnail_url
                    if not active_obj.published_at and scraped.published_at:
                        active_obj.published_at = scraped.published_at
                    active_obj.save(
                        update_fields=[
                            'views_count',
                            'likes_count',
                            'comments_count',
                            'shares_count',
                            'saves_count',
                            'is_pinned',
                            'scraped_at',
                            'thumbnail_url',
                            'published_at',
                            'updated_at',
                        ]
                    )

                if scraped.is_pinned:
                    # Un video fijado antiguo aparece arriba del feed; no debe cortar el scraping.
                    continue

                if not full_sync:
                    stopped_early = True
                    stopped_at_video_id = scraped.video_id
                    logger.info(
                        "[TikTokSync] Detención incremental para @%s al encontrar video existente %s "
                        "(nuevos=%d, inspeccionados=%d).",
                        clean_user,
                        stopped_at_video_id,
                        new_count,
                        inspected,
                    )
                    break
            else:
                scraped = scraper.enrich_video(scraped)
                defaults = scraped.to_model_defaults()
                created_video = TikTokVideo.objects.create(
                    video_id=scraped.video_id,
                    **defaults,
                )
                existing_ids.add(created_video.video_id)
                active_videos[created_video.video_id] = created_video
                new_video_ids.append(created_video.video_id)
                new_count += 1

                if not newest_video_id:
                    newest_video_id = created_video.video_id
                    newest_published_at = created_video.published_at

            if max_videos is not None and inspected >= max_videos:
                break

        deleted_count = 0
        deleted_video_ids: List[str] = []
        if verify_deleted:
            verify_res = verify_stored_videos(username=clean_user, checker=checker)
            deleted_count = verify_res['deleted_count']
            deleted_video_ids = verify_res['deleted_video_ids']

        active_strategy = getattr(scraper, 'active_strategy', '') or getattr(
            scraper, 'strategy_name', ''
        )
        run.status = TikTokScrapeRun.STATUS_SUCCESS
        run.scraper_strategy = active_strategy
        run.finished_at = timezone.now()
        run.videos_inspected = inspected
        run.new_videos_count = new_count
        run.existing_videos_skipped = existing_skipped
        run.videos_marked_deleted = deleted_count
        run.stopped_early = stopped_early
        run.stopped_at_video_id = stopped_at_video_id
        run.newest_video_id = newest_video_id
        run.newest_published_at = newest_published_at
        run.details = {
            'full_sync': full_sync,
            'verify_deleted': verify_deleted,
            'new_video_ids': new_video_ids,
            'deleted_video_ids': deleted_video_ids,
        }
        run.save()

        return {
            'run_id': run.id,
            'status': run.status,
            'account_username': clean_user,
            'profile_url': target_url,
            'trigger_type': trigger_type,
            'scraper_strategy': run.scraper_strategy,
            'videos_inspected': inspected,
            'new_videos_count': new_count,
            'existing_videos_skipped': existing_skipped,
            'videos_marked_deleted': deleted_count,
            'stopped_early': stopped_early,
            'stopped_at_video_id': stopped_at_video_id,
            'new_video_ids': new_video_ids,
            'deleted_video_ids': deleted_video_ids,
            'started_at': run.started_at,
            'finished_at': run.finished_at,
        }

    except TikTokScraperError as exc:
        logger.error("[TikTokSync] Error de scraping para @%s: %s", clean_user, exc)
        if run is not None:
            run.status = (
                TikTokScrapeRun.STATUS_PARTIAL
                if locals().get('new_count', 0) > 0
                else TikTokScrapeRun.STATUS_FAILED
            )
            run.finished_at = timezone.now()
            run.videos_inspected = locals().get('inspected', 0)
            run.new_videos_count = locals().get('new_count', 0)
            run.existing_videos_skipped = locals().get('existing_skipped', 0)
            run.error_message = str(exc)
            run.save()
        return {
            'run_id': run.id if run else None,
            'status': run.status if run else TikTokScrapeRun.STATUS_FAILED,
            'account_username': clean_user,
            'profile_url': target_url,
            'new_videos_count': locals().get('new_count', 0),
            'videos_inspected': locals().get('inspected', 0),
            'error': str(exc),
        }

    except Exception as exc:
        logger.exception("[TikTokSync] Error inesperado sincronizando @%s: %s", clean_user, exc)
        if run is not None:
            run.status = TikTokScrapeRun.STATUS_FAILED
            run.finished_at = timezone.now()
            run.error_message = str(exc)
            run.save()
        return {
            'run_id': run.id if run else None,
            'status': TikTokScrapeRun.STATUS_FAILED,
            'account_username': clean_user,
            'profile_url': target_url,
            'new_videos_count': locals().get('new_count', 0),
            'videos_inspected': locals().get('inspected', 0),
            'error': str(exc),
        }

    finally:
        _sync_lock.release()
