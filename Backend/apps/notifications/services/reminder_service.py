import datetime
import logging
from typing import Optional, Dict, Any, List
from django.utils import timezone
from apps.notifications.models import SpecialCommercialDate
from apps.notifications.services.dispatcher import notify_event

logger = logging.getLogger(__name__)


def _format_days_phrase(days_left: int) -> str:
    if days_left == 0:
        return "hoy"
    if days_left == 1:
        return "en 1 día"
    return f"en {days_left} días"


def _evaluate_season(
    season: SpecialCommercialDate,
    today: datetime.date,
    force: bool = False
) -> Optional[Dict[str, Any]]:
    """Evalúa una sola temporada comercial y emite la alerta web si aplica."""
    if not season.is_active or season.is_deleted:
        return None

    should_notify, days_left, target_year = season.should_trigger_notification(today)

    if force:
        next_date = season.get_next_occurrence(today)
        days_left = (next_date - today).days
        target_year = next_date.year
        should_notify = 0 <= days_left <= season.days_in_advance

    if not should_notify:
        return None

    next_date = season.get_next_occurrence(today)
    when_label = _format_days_phrase(days_left)
    title = f"Recordatorio Comercial: {season.name} ({when_label})"
    strategy_text = (
        season.suggested_strategy
        or season.description
        or "Configura promociones, descuentos y combos con anticipación en el panel administrativo."
    )

    message = (
        f'La temporada comercial "{season.name}" está próxima a ocurrir el '
        f"{next_date.strftime('%d/%m/%Y')} ({when_label}).\n"
        f"Estrategia sugerida: {strategy_text}"
    )

    alert = notify_event(
        event_type='commercial_season',
        title=title,
        message=message,
        commercial_date=season,
        event_year=target_year,
        days_until_event=days_left,
        channels=['web'],
        metadata={
            'slug': season.slug,
            'season_name': season.name,
            'target_date': next_date.isoformat(),
            'days_in_advance': season.days_in_advance,
        }
    )

    season.last_notified_year = target_year
    season.save(update_fields=['last_notified_year', 'updated_at'])

    logger.info("[ReminderService] Alerta web generada para '%s' (%d días restantes)", season.name, days_left)
    return {
        'id': alert.id,
        'season': season.name,
        'days_left': days_left,
        'target_year': target_year,
    }


def evaluate_commercial_date(
    season: SpecialCommercialDate,
    reference_date: Optional[datetime.date] = None,
    force: bool = False
) -> Optional[Dict[str, Any]]:
    """Evalúa inmediatamente una fecha comercial puntual (p. ej. al crearla o editarla)."""
    today = reference_date or timezone.localdate()
    return _evaluate_season(season, today=today, force=force)


def check_and_send_commercial_reminders(
    reference_date: Optional[datetime.date] = None,
    force: bool = False
) -> Dict[str, Any]:
    """
    Verifica las temporadas comerciales especiales activas y emite alertas web
    si se encuentran dentro de su ventana de anticipación configurada.
    """
    today = reference_date or timezone.localdate()
    active_dates = list(SpecialCommercialDate.objects.filter(is_active=True, is_deleted=False))

    notified_list: List[Dict[str, Any]] = []
    skipped_count = 0

    for season in active_dates:
        alert_summary = _evaluate_season(season, today=today, force=force)
        if alert_summary:
            notified_list.append(alert_summary)
        else:
            skipped_count += 1

    return {
        'evaluation_date': today.isoformat(),
        'total_evaluated': len(active_dates),
        'notified_count': len(notified_list),
        'skipped_count': skipped_count,
        'alerts': notified_list,
    }
