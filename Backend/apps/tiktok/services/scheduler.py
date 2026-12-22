import datetime
import logging
import os
import sys
import threading
import time
from typing import Any, Dict, Optional

from django.conf import settings
from django.utils import timezone

logger = logging.getLogger(__name__)

DEFAULT_INTERVAL_HOURS = 12
_scheduler_thread: Optional[threading.Thread] = None
_stop_event = threading.Event()


def get_scrape_interval_seconds() -> int:
    hours = float(getattr(settings, 'TIKTOK_SCRAPE_INTERVAL_HOURS', DEFAULT_INTERVAL_HOURS) or DEFAULT_INTERVAL_HOURS)
    return max(60, int(hours * 3600))


def _compute_initial_delay_seconds(interval_seconds: int) -> int:
    """
    Calcula cuántos segundos esperar antes de la primera ejecución automática
    consultando el último scrape registrado en base de datos para respetar el
    ciclo de 12 horas incluso tras reinicios del servidor.
    """
    try:
        from apps.tiktok.models import TikTokScrapeRun
        from apps.tiktok.services.sync_service import get_default_tiktok_username

        username = get_default_tiktok_username()
        last_run = (
            TikTokScrapeRun.objects.filter(
                account_username=username,
                status__in=[TikTokScrapeRun.STATUS_SUCCESS, TikTokScrapeRun.STATUS_PARTIAL],
                is_deleted=False,
            )
            .order_by('-started_at')
            .first()
        )
        if last_run is None:
            return 0

        elapsed = (timezone.now() - last_run.started_at).total_seconds()
        if elapsed >= interval_seconds:
            return 0
        return max(5, int(interval_seconds - elapsed))
    except Exception as exc:
        logger.debug("[TikTokScheduler] No se pudo consultar última ejecución: %s", exc)
        return 60


def _sleep_interruptible(seconds: int) -> None:
    elapsed = 0
    while elapsed < seconds and not _stop_event.is_set():
        step = min(5, seconds - elapsed)
        time.sleep(step)
        elapsed += step


def _scheduler_loop(interval_seconds: Optional[int] = None) -> None:
    interval = interval_seconds or get_scrape_interval_seconds()
    logger.info(
        "[TikTokScheduler] Programador automático iniciado (intervalo=%d segundos / %.1f horas).",
        interval,
        interval / 3600.0,
    )

    # Espera breve para permitir que Django y la BD terminen de inicializarse
    _sleep_interruptible(15)
    if _stop_event.is_set():
        return

    initial_delay = _compute_initial_delay_seconds(interval)
    if initial_delay > 0:
        logger.info(
            "[TikTokScheduler] Último scrape reciente encontrado. Próxima ejecución en %d segundos.",
            initial_delay,
        )
        _sleep_interruptible(initial_delay)

    while not _stop_event.is_set():
        try:
            from apps.tiktok.models import TikTokScrapeRun
            from apps.tiktok.services.sync_service import sync_tiktok_videos

            logger.info("[TikTokScheduler] Ejecutando scraping incremental automático de TikTok...")
            result = sync_tiktok_videos(
                trigger_type=TikTokScrapeRun.TRIGGER_SCHEDULED,
                full_sync=True,
            )
            logger.info(
                "[TikTokScheduler] Ciclo completado: status=%s, nuevos=%s, omitidos=%s, corte_temprano=%s",
                result.get('status'),
                result.get('new_videos_count', 0),
                result.get('existing_videos_skipped', 0),
                result.get('stopped_early', False),
            )
        except Exception as exc:
            logger.error("[TikTokScheduler] Error en ciclo automático: %s", exc)

        _sleep_interruptible(interval)


def start_tiktok_scheduler() -> None:
    """
    Arranca el hilo daemon encargado del scraping automático cada 12 horas.
    Evita ejecutarse durante comandos CLI de administración, tests o procesos padre de autoreload.
    """
    global _scheduler_thread

    if not getattr(settings, 'TIKTOK_AUTO_SCHEDULER_ENABLED', True):
        return

    entry_script = os.path.basename(sys.argv[0] or '').lower() if sys.argv else ''
    if entry_script == 'manage.py' and 'runserver' not in sys.argv:
        return

    disallowed_commands = {
        'migrate',
        'makemigrations',
        'showmigrations',
        'test',
        'pytest',
        'shell',
        'collectstatic',
        'createsuperuser',
        'createsuperdev',
        'seed_users',
        'seed_commercial_dates',
        'import_config_seed',
        'sync_tiktok',
        'check_commercial_reminders',
        'check',
    }
    for arg in sys.argv:
        if arg in disallowed_commands:
            return

    if 'runserver' in sys.argv and '--noreload' not in sys.argv and os.environ.get('RUN_MAIN') != 'true':
        return

    if _scheduler_thread is not None and _scheduler_thread.is_alive():
        return

    _stop_event.clear()
    _scheduler_thread = threading.Thread(
        target=_scheduler_loop,
        name='TikTokAutoScraperThread',
        daemon=True,
    )
    _scheduler_thread.start()
    logger.info("[TikTokScheduler] Hilo TikTokAutoScraperThread iniciado con éxito.")


def stop_tiktok_scheduler() -> None:
    """Detiene el hilo del programador automático."""
    _stop_event.set()


def get_sync_schedule_info(username: Optional[str] = None) -> Dict[str, Any]:
    """Retorna el estado actual del calendario de sincronización cada 12 horas."""
    from apps.tiktok.models import TikTokScrapeRun, TikTokVideo
    from apps.tiktok.services.sync_service import (
        get_default_tiktok_profile_url,
        get_default_tiktok_username,
    )

    clean_user = username or get_default_tiktok_username()
    interval_hours = float(getattr(settings, 'TIKTOK_SCRAPE_INTERVAL_HOURS', DEFAULT_INTERVAL_HOURS) or DEFAULT_INTERVAL_HOURS)

    last_run = (
        TikTokScrapeRun.objects.filter(account_username=clean_user, is_deleted=False)
        .order_by('-started_at')
        .first()
    )
    last_success = (
        TikTokScrapeRun.objects.filter(
            account_username=clean_user,
            status__in=[TikTokScrapeRun.STATUS_SUCCESS, TikTokScrapeRun.STATUS_PARTIAL],
            is_deleted=False,
        )
        .order_by('-started_at')
        .first()
    )

    next_scheduled_at = None
    if last_success is not None:
        next_scheduled_at = last_success.started_at + datetime.timedelta(hours=interval_hours)

    return {
        'account_username': clean_user,
        'profile_url': get_default_tiktok_profile_url(clean_user),
        'interval_hours': interval_hours,
        'scheduler_enabled': bool(getattr(settings, 'TIKTOK_AUTO_SCHEDULER_ENABLED', True)),
        'scheduler_thread_alive': bool(_scheduler_thread and _scheduler_thread.is_alive()),
        'active_videos_count': TikTokVideo.objects.filter(account_username=clean_user, is_deleted=False).count(),
        'deleted_videos_count': TikTokVideo.all_objects.filter(account_username=clean_user, is_deleted=True).count(),
        'last_run': {
            'id': last_run.id,
            'status': last_run.status,
            'trigger_type': last_run.trigger_type,
            'scraper_strategy': last_run.scraper_strategy,
            'started_at': last_run.started_at,
            'finished_at': last_run.finished_at,
            'new_videos_count': last_run.new_videos_count,
            'existing_videos_skipped': last_run.existing_videos_skipped,
            'stopped_early': last_run.stopped_early,
            'stopped_at_video_id': last_run.stopped_at_video_id,
            'error_message': last_run.error_message,
        }
        if last_run
        else None,
        'next_scheduled_at': next_scheduled_at,
    }
