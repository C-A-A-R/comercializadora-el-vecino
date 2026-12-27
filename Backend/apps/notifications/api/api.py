from django.http import StreamingHttpResponse
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView
from apps.user.api.permisos import IsAdmin

from apps.base.api import BaseViewSet
from apps.notifications.models import SpecialCommercialDate, CommercialEventAlert
from apps.notifications.api.serializers import (
    SpecialCommercialDateSerializer,
    CommercialEventAlertSerializer
)
from apps.notifications.services.reminder_service import (
    check_and_send_commercial_reminders,
    evaluate_commercial_date,
)
from apps.notifications.services.dispatcher import notify_event
from apps.notifications.services.sse_stream import register_client, sse_event_generator


class SpecialCommercialDateViewSet(BaseViewSet):
    """
    ViewSet para la administración de fechas comerciales especiales:
    - Listado paginado y ordenado por mes/día.
    - Creación y edición manual de fechas comerciales por el administrador.
    - Evaluación automática inmediata si la fecha creada/editada entra en su ventana de aviso.
    - Borrado lógico heredado de BaseViewSet.
    - Acciones para evaluar recordatorios bajo demanda o enviar alertas de prueba web/SSE.
    """
    permission_classes = [IsAdmin]
    queryset = SpecialCommercialDate.objects.all()
    serializer_class = SpecialCommercialDateSerializer
    filterset_fields = ['month', 'is_active']
    search_fields = ['name', 'description', 'suggested_strategy']
    ordering_fields = ['month', 'day', 'days_in_advance', 'name', 'created_at']
    ordering = ['month', 'day']

    def perform_create(self, serializer):
        season = serializer.save()
        evaluate_commercial_date(season)

    def perform_update(self, serializer):
        instance = serializer.instance
        new_month = serializer.validated_data.get('month', instance.month)
        new_day = serializer.validated_data.get('day', instance.day)
        date_changed = (new_month != instance.month) or (new_day != instance.day)

        season = serializer.save()
        if date_changed and season.last_notified_year is not None:
            season.last_notified_year = None
            season.save(update_fields=['last_notified_year', 'updated_at'])

        evaluate_commercial_date(season)

    @action(detail=True, methods=['post'], url_path='test-alert')
    def test_alert(self, request, pk=None):
        """
        Dispara una alerta de prueba inmediata hacia el panel web y SSE para esta fecha especial.
        """
        season = self.get_object()
        days_left = season.days_until()
        next_date = season.get_next_occurrence()

        title = f"[TEST] Alerta de Prueba: {season.name}"
        strategy_text = season.suggested_strategy or season.description or 'Sin estrategia'
        message = (
            f'Notificación de prueba para "{season.name}". '
            f"Próxima fecha: {next_date.strftime('%d/%m/%Y')} (faltan {days_left} días).\n"
            f"Estrategia configurada: {strategy_text}\n"
            f"Anticipación configurada: {season.days_in_advance} días."
        )

        alert = notify_event(
            event_type='commercial_season',
            title=title,
            message=message,
            commercial_date=season,
            event_year=next_date.year,
            days_until_event=days_left,
            channels=['web'],
            metadata={'test': True, 'slug': season.slug, 'season_name': season.name}
        )

        serializer = CommercialEventAlertSerializer(alert)
        return Response({
            'detail': 'Alerta de prueba emitida correctamente',
            'alert': serializer.data
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='check-now')
    def check_now(self, request):
        """
        Ejecuta manualmente el motor de recordatorios para evaluar todas las temporadas activas.
        """
        force = bool(request.data.get('force', False))
        result = check_and_send_commercial_reminders(force=force)
        return Response(result, status=status.HTTP_200_OK)


class CommercialEventAlertViewSet(BaseViewSet):
    """
    ViewSet para consultar y gestionar el historial de notificaciones y alertas activas:
    - Filtrado por estado de lectura (is_read) y tipo de evento (event_type).
    - Soporta marcar alertas leídas individualmente o en lote.
    - Permite emitir eventos personalizados hacia la barra administrativa web.
    """
    permission_classes = [IsAdmin]
    queryset = CommercialEventAlert.objects.all()
    serializer_class = CommercialEventAlertSerializer
    filterset_fields = ['is_read', 'event_type']
    search_fields = ['title', 'message']
    ordering_fields = ['created_at', 'id', 'is_read']
    ordering = ['-created_at', '-id']

    @action(detail=True, methods=['post'], url_path='mark-read')
    def mark_read(self, request, pk=None):
        """Marca una alerta individual como leída en la web."""
        alert = self.get_object()
        alert.mark_as_read()
        serializer = self.get_serializer(alert)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='mark-all-read')
    def mark_all_read(self, request):
        """Marca todas las alertas no leídas como leídas en una sola consulta."""
        updated_count = CommercialEventAlert.objects.filter(is_read=False).update(
            is_read=True,
            read_at=timezone.now()
        )
        return Response({
            'detail': f'{updated_count} alertas fueron marcadas como leídas exitosamente.',
            'count': updated_count
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='active')
    def active_alerts(self, request):
        """Retorna las alertas no leídas ordenadas cronológicamente."""
        unread_qs = self.get_queryset().filter(is_read=False)
        unread_count = unread_qs.count()
        serializer = self.get_serializer(unread_qs[:50], many=True)
        return Response({
            'unread_count': unread_count,
            'results': serializer.data
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['post'], url_path='broadcast')
    def broadcast_custom_event(self, request):
        """
        Permite enviar una notificación por eventos importantes en el catálogo o ERP
        (e.g., producto sin stock, promo relámpago, aviso del sistema).
        """
        title = request.data.get('title')
        message = request.data.get('message')
        event_type = request.data.get('event_type', 'system_alert')
        channels = request.data.get('channels', ['web'])
        metadata = request.data.get('metadata', {})

        if not title or not message:
            return Response(
                {'error': 'Los campos title y message son obligatorios.'},
                status=status.HTTP_400_BAD_REQUEST
            )

        alert = notify_event(
            event_type=event_type,
            title=title,
            message=message,
            channels=channels,
            metadata=metadata
        )

        serializer = self.get_serializer(alert)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class NotificationStreamView(APIView):
    """
    Endpoint de Streaming en Vivo (Server-Sent Events / SSE):
    GET /api/notifications/stream/
    
    Permite al frontend web reaccionar de inmediato 'en vivo' a nuevas notificaciones
    sin requerir polling constante ni Websockets pesados con Redis.
    """
    permission_classes = [IsAdmin]

    def get(self, request, *args, **kwargs):
        client_queue = register_client()
        response = StreamingHttpResponse(
            sse_event_generator(client_queue),
            content_type='text/event-stream'
        )
        response['Cache-Control'] = 'no-cache, no-transform'
        response['X-Accel-Buffering'] = 'no'
        return response
