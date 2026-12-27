import logging
from typing import Optional, List, Dict, Any
from django.dispatch import Signal
from apps.notifications.services.sse_stream import broadcast_sse_event

logger = logging.getLogger(__name__)

# Señal Django para desacoplamiento total: cualquier app puede disparar esta señal
# notification_requested.send(sender=..., event_type=..., title=..., message=..., ...)
notification_requested = Signal()


def notify_event(
    event_type: str,
    title: str,
    message: str,
    commercial_date=None,
    event_year: Optional[int] = None,
    days_until_event: Optional[int] = None,
    channels: Optional[List[str]] = None,
    metadata: Optional[Dict[str, Any]] = None,
) -> Any:
    """
    Despachador central de notificaciones web para todo el sistema.

    Persiste cada alerta en base de datos y la transmite en vivo al panel
    administrativo mediante Server-Sent Events (SSE).
    """
    from apps.notifications.models import CommercialEventAlert

    target_channels = channels or ['web']
    meta_dict = metadata or {}

    alert = CommercialEventAlert.objects.create(
        event_type=event_type,
        commercial_date=commercial_date,
        title=title,
        message=message,
        event_year=event_year,
        days_until_event=days_until_event,
        metadata=meta_dict,
        is_read=False
    )

    if 'web' in target_channels:
        try:
            sse_payload = {
                'id': alert.id,
                'event_type': alert.event_type,
                'commercial_date': alert.commercial_date_id,
                'title': alert.title,
                'message': alert.message,
                'days_until_event': alert.days_until_event,
                'created_at': alert.created_at.isoformat() if alert.created_at else None,
                'is_read': alert.is_read,
                'metadata': alert.metadata,
            }
            broadcast_sse_event('notification', sse_payload)
            logger.info("[Dispatcher] Alerta emitida al panel web (ID %d): %s", alert.id, title)
        except Exception as e:
            logger.error("[Dispatcher] Error al emitir evento SSE: %s", str(e))

    return alert


def _handle_notification_signal(sender, **kwargs):
    """Receptor de la señal notification_requested."""
    event_type = kwargs.get('event_type', 'system_alert')
    title = kwargs.get('title', 'Notificación del Sistema')
    message = kwargs.get('message', '')
    channels = kwargs.get('channels', ['web'])
    metadata = kwargs.get('metadata', {})
    notify_event(
        event_type=event_type,
        title=title,
        message=message,
        channels=channels,
        metadata=metadata
    )


notification_requested.connect(_handle_notification_signal)
