from django.conf import settings
from django.shortcuts import get_object_or_404
from django_filters.rest_framework import DjangoFilterBackend
from drf_yasg.utils import swagger_auto_schema
from rest_framework import filters, generics, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response

from apps.base.api import BaseViewSet
from apps.base.pagination import StandardResultsSetPagination
from apps.tiktok.api.serializers import (
    TikTokBatchVerifySerializer,
    TikTokReportUnavailableSerializer,
    TikTokScrapeRunSerializer,
    TikTokSyncTriggerSerializer,
    TikTokVideoSerializer,
)
from apps.tiktok.models import TikTokScrapeRun, TikTokVideo
from apps.tiktok.services.availability import TikTokAvailabilityChecker
from apps.tiktok.services.exceptions import TikTokVideoUnavailableError
from apps.tiktok.services.scheduler import get_sync_schedule_info
from apps.tiktok.services.schemas import extract_video_id_from_url, normalize_username
from apps.tiktok.services.sync_service import sync_tiktok_videos, verify_stored_videos
from apps.user.api.permisos import IsAdminOrReadOnly


def _is_truthy(value) -> bool:
    if isinstance(value, bool):
        return value
    return str(value or '').strip().lower() in ('1', 'true', 'yes', 'si')


def _apply_unavailable_report(video: TikTokVideo, reason: str, error_detail: str, verify: bool) -> Response:
    """
    Maneja el reporte de indisponibilidad de un video (por error al llamarlo o desde el frontend).
    """
    if video.is_deleted:
        return Response(
            {
                'detail': 'El video ya se encontraba eliminado lógicamente.',
                'id': video.id,
                'video_id': video.video_id,
                'deleted': True,
                'is_deleted': True,
                'already_deleted': True,
                'unavailable_reason': video.unavailable_reason,
            },
            status=status.HTTP_200_OK,
        )

    combined_reason = reason or 'reported_by_frontend'
    if error_detail:
        combined_reason = f"{combined_reason}: {error_detail}"[:255]

    if verify:
        checker = TikTokAvailabilityChecker()
        outcome = checker.verify_and_update_video(video)
        if outcome['deleted']:
            return Response(
                {
                    'detail': 'Se confirmó que el video no existe en TikTok y fue eliminado lógicamente.',
                    **outcome,
                },
                status=status.HTTP_200_OK,
            )
        if outcome['is_available'] is True:
            video.unavailable_reports_count = (video.unavailable_reports_count or 0) + 1
            video.save(update_fields=['unavailable_reports_count', 'updated_at'])
            return Response(
                {
                    'detail': 'El video respondió activo en TikTok; se registró el reporte sin eliminar.',
                    **outcome,
                    'unavailable_reports_count': video.unavailable_reports_count,
                },
                status=status.HTTP_200_OK,
            )
        # Si la verificación con TikTok fue inconclusa (ej. red/rate-limit), respeta el reporte del frontend

    threshold = max(1, int(getattr(settings, 'TIKTOK_UNAVAILABLE_REPORT_THRESHOLD', 1) or 1))
    new_report_count = (video.unavailable_reports_count or 0) + 1

    if new_report_count >= threshold:
        video.mark_unavailable(reason=combined_reason, increment_report=True)
        return Response(
            {
                'detail': 'Video marcado como eliminado lógicamente de la base de datos.',
                'id': video.id,
                'video_id': video.video_id,
                'deleted': True,
                'is_deleted': True,
                'already_deleted': False,
                'unavailable_reason': video.unavailable_reason,
                'unavailable_reports_count': video.unavailable_reports_count,
            },
            status=status.HTTP_200_OK,
        )

    video.unavailable_reports_count = new_report_count
    video.save(update_fields=['unavailable_reports_count', 'updated_at'])
    return Response(
        {
            'detail': 'Reporte de indisponibilidad registrado.',
            'id': video.id,
            'video_id': video.video_id,
            'deleted': False,
            'is_deleted': False,
            'unavailable_reports_count': video.unavailable_reports_count,
            'threshold': threshold,
        },
        status=status.HTTP_200_OK,
    )


class TikTokVideoViewSet(BaseViewSet):
    """
    ViewSet para listar, consultar, sincronizar y gestionar videos de TikTok:
    - GET /api/tiktok/videos/: Listado paginado desde BD (sin scrapear en cada petición).
    - GET /api/tiktok/videos/{id}/: Detalle desde BD (opcional ?verify=true para detectar bajas en vivo).
    - POST /api/tiktok/videos/{id}/report-unavailable/: El frontend notifica error de reproducción/existencia -> borrado lógico.
    - POST /api/tiktok/videos/report-unavailable/: Reporte por id, video_id o video_url -> borrado lógico.
    - POST /api/tiktok/videos/{id}/verify/: Verifica contra TikTok y aplica borrado lógico si dejó de existir.
    - POST /api/tiktok/videos/verify-availability/: Verificación en lote.
    - POST /api/tiktok/videos/sync/: Ejecuta el scraper incremental manualmente.
    - GET /api/tiktok/videos/sync-status/: Consulta el estado del ciclo automático de 12 horas.
    """

    permission_classes = [IsAdminOrReadOnly]
    serializer_class = TikTokVideoSerializer
    filterset_fields = ['account_username', 'is_pinned']
    search_fields = ['video_id', 'title', 'description', 'author_handle', 'author_name']
    ordering_fields = [
        'id',
        'published_at',
        'scraped_at',
        'views_count',
        'likes_count',
        'comments_count',
        'shares_count',
        'created_at',
    ]
    ordering = ['-published_at', '-id']

    def get_queryset(self):
        qs = TikTokVideo.objects.filter(is_deleted=False)
        if getattr(self, 'swagger_fake_view', False) or not self.request:
            return qs
        username = self.request.query_params.get('username')
        if username:
            qs = qs.filter(account_username=normalize_username(username))
        return qs

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        if _is_truthy(request.query_params.get('verify')):
            checker = TikTokAvailabilityChecker()
            try:
                checker.verify_and_update_video(instance, raise_on_unavailable=True)
            except TikTokVideoUnavailableError as exc:
                return Response(
                    {
                        'detail': str(exc),
                        'id': instance.id,
                        'video_id': instance.video_id,
                        'deleted': True,
                        'is_deleted': True,
                        'unavailable_reason': exc.reason,
                    },
                    status=status.HTTP_410_GONE,
                )

        serializer = self.get_serializer(instance)
        return Response(serializer.data, status=status.HTTP_200_OK)

    @swagger_auto_schema(request_body=TikTokReportUnavailableSerializer)
    @action(detail=True, methods=['post'], url_path='report-unavailable')
    def report_unavailable_detail(self, request, pk=None):
        """
        Notifica desde el frontend que este video arrojó error o dejó de existir,
        procediendo a su borrado lógico en base de datos.
        """
        video = get_object_or_404(TikTokVideo.all_objects, pk=pk)
        serializer = TikTokReportUnavailableSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        return _apply_unavailable_report(
            video=video,
            reason=data.get('reason', 'reported_by_frontend'),
            error_detail=data.get('error_detail', ''),
            verify=bool(data.get('verify', False)),
        )

    @swagger_auto_schema(request_body=TikTokReportUnavailableSerializer)
    @action(detail=False, methods=['post'], url_path='report-unavailable')
    def report_unavailable(self, request):
        """
        Endpoint general para que el frontend notifique un video roto/eliminado enviando
        su `id`, `video_id` o `video_url`.
        """
        serializer = TikTokReportUnavailableSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        pk = data.get('id')
        video_id = (data.get('video_id') or '').strip()
        video_url = (data.get('video_url') or '').strip()

        if not video_id and video_url:
            video_id = extract_video_id_from_url(video_url)

        video = None
        if pk is not None:
            video = TikTokVideo.all_objects.filter(pk=pk).first()
        elif video_id:
            video = TikTokVideo.all_objects.filter(video_id=video_id).first()
        elif video_url:
            video = TikTokVideo.all_objects.filter(video_url=video_url).first()
        else:
            return Response(
                {'error': 'Debe proporcionar id, video_id o video_url.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if video is None:
            return Response(
                {'error': 'No se encontró ningún video coincidente en la base de datos.'},
                status=status.HTTP_404_NOT_FOUND,
            )

        return _apply_unavailable_report(
            video=video,
            reason=data.get('reason', 'reported_by_frontend'),
            error_detail=data.get('error_detail', ''),
            verify=bool(data.get('verify', False)),
        )

    @action(detail=True, methods=['post', 'get'], url_path='verify')
    def verify_video(self, request, pk=None):
        """
        Llama/verifica el video directamente en TikTok.
        Si TikTok arroja error de inexistencia, aplica borrado lógico automáticamente.
        """
        video = self.get_object()
        checker = TikTokAvailabilityChecker()
        outcome = checker.verify_and_update_video(video)

        if outcome['is_available'] is None:
            return Response(
                {
                    'detail': 'No se pudo confirmar el estado con TikTok por un error transitorio.',
                    **outcome,
                },
                status=status.HTTP_503_SERVICE_UNAVAILABLE,
            )

        return Response(outcome, status=status.HTTP_200_OK)

    @swagger_auto_schema(request_body=TikTokBatchVerifySerializer)
    @action(detail=False, methods=['post'], url_path='verify-availability')
    def verify_availability(self, request):
        """Verifica en lote videos almacenados en BD y borra lógicamente los eliminados en TikTok."""
        serializer = TikTokBatchVerifySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = verify_stored_videos(
            username=data.get('username') or None,
            video_ids=data.get('video_ids') or None,
            limit=data.get('limit', 50),
        )
        return Response(result, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='restore')
    def restore(self, request, pk=None):
        """Restaura un video eliminado lógicamente."""
        video = get_object_or_404(TikTokVideo.all_objects, pk=pk)
        video.restore_video()
        return Response(self.get_serializer(video).data, status=status.HTTP_200_OK)

    @swagger_auto_schema(request_body=TikTokSyncTriggerSerializer)
    @action(detail=False, methods=['post'], url_path='sync')
    def sync(self, request):
        """
        Dispara manualmente el servicio de scraper incremental.
        Por defecto realiza un barrido completo (`full_sync=true`) para recuperar
        todos los videos incluso después de reinicios o restauraciones parciales.
        """
        serializer = TikTokSyncTriggerSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        result = sync_tiktok_videos(
            username=data.get('username') or None,
            trigger_type=TikTokScrapeRun.TRIGGER_MANUAL,
            full_sync=bool(data.get('full_sync', True)),
            verify_deleted=bool(data.get('verify_deleted', False)),
            max_videos=data.get('max_videos'),
        )

        if result.get('status') == 'already_running':
            return Response(result, status=status.HTTP_409_CONFLICT)
        if result.get('status') == TikTokScrapeRun.STATUS_FAILED:
            return Response(result, status=status.HTTP_502_BAD_GATEWAY)
        return Response(result, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='sync-status')
    def sync_status(self, request):
        """Retorna información de la última ejecución y próxima corrida automática cada 12h."""
        username = request.query_params.get('username')
        clean_user = normalize_username(username) if username else None
        return Response(get_sync_schedule_info(clean_user), status=status.HTTP_200_OK)


class TikTokReelsListAPIView(generics.ListAPIView):
    """
    Endpoint alias compatible con el cliente frontend (/api/tiktok/reels/)
    que devuelve los videos paginados directamente desde la BD.
    """

    permission_classes = [permissions.AllowAny]
    serializer_class = TikTokVideoSerializer
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['account_username', 'is_pinned']
    search_fields = ['video_id', 'title', 'description', 'author_handle', 'author_name']
    ordering_fields = ['id', 'published_at', 'scraped_at', 'views_count', 'likes_count']
    ordering = ['-published_at', '-id']

    def get_queryset(self):
        qs = TikTokVideo.objects.filter(is_deleted=False)
        if getattr(self, 'swagger_fake_view', False) or not self.request:
            return qs
        username = self.request.query_params.get('username')
        if username:
            qs = qs.filter(account_username=normalize_username(username))
        return qs


class TikTokScrapeRunViewSet(viewsets.ReadOnlyModelViewSet):
    """Historial paginado de ejecuciones del scraper de TikTok."""

    permission_classes = [permissions.AllowAny]
    serializer_class = TikTokScrapeRunSerializer
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    filterset_fields = ['account_username', 'status', 'trigger_type', 'stopped_early']
    search_fields = ['account_username', 'stopped_at_video_id', 'newest_video_id', 'error_message']
    ordering_fields = ['id', 'started_at', 'finished_at', 'new_videos_count']
    ordering = ['-started_at', '-id']

    def get_queryset(self):
        return TikTokScrapeRun.objects.filter(is_deleted=False)
