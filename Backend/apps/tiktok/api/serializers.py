from rest_framework import serializers

from apps.tiktok.models import TikTokScrapeRun, TikTokVideo


class TikTokVideoSerializer(serializers.ModelSerializer):
    """Serializador principal para videos de TikTok almacenados en BD."""

    author = serializers.CharField(source='author_handle', read_only=True)
    thumbnail = serializers.CharField(source='thumbnail_url', read_only=True)
    views = serializers.IntegerField(source='views_count', read_only=True)
    likes = serializers.IntegerField(source='likes_count', read_only=True)
    comments = serializers.IntegerField(source='comments_count', read_only=True)
    shares = serializers.IntegerField(source='shares_count', read_only=True)

    class Meta:
        model = TikTokVideo
        fields = [
            'id',
            'video_id',
            'account_username',
            'author_handle',
            'author',
            'author_name',
            'author_avatar_url',
            'title',
            'description',
            'video_url',
            'embed_url',
            'thumbnail_url',
            'thumbnail',
            'dynamic_cover_url',
            'play_url',
            'duration',
            'views_count',
            'views',
            'likes_count',
            'likes',
            'comments_count',
            'comments',
            'shares_count',
            'shares',
            'saves_count',
            'is_pinned',
            'published_at',
            'scraped_at',
            'last_verified_at',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'author',
            'thumbnail',
            'views',
            'likes',
            'comments',
            'shares',
            'scraped_at',
            'last_verified_at',
            'created_at',
            'updated_at',
        ]


class TikTokReportUnavailableSerializer(serializers.Serializer):
    """Payload para reportar desde frontend/cliente que un video dejó de existir o falló."""

    id = serializers.IntegerField(
        required=False,
        help_text='ID primario en BD (requerido en el endpoint general si no se envía video_id/video_url).',
    )
    video_id = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=64,
        help_text='ID único del video en TikTok.',
    )
    video_url = serializers.URLField(
        required=False,
        allow_blank=True,
        max_length=1000,
        help_text='URL del video en TikTok.',
    )
    reason = serializers.CharField(
        required=False,
        default='reported_by_frontend',
        max_length=255,
        help_text='Motivo reportado (ej. playback_error, embed_404, video_not_found).',
    )
    error_detail = serializers.CharField(
        required=False,
        allow_blank=True,
        default='',
        max_length=500,
        help_text='Detalle técnico del error observado por el frontend.',
    )
    verify = serializers.BooleanField(
        required=False,
        default=False,
        help_text='Si es True, el backend valida con TikTok antes de borrar lógicamente.',
    )


class TikTokSyncTriggerSerializer(serializers.Serializer):
    """Payload opcional para disparar el scraper incremental manualmente."""

    username = serializers.CharField(required=False, allow_blank=True, max_length=100)
    full_sync = serializers.BooleanField(required=False, default=False)
    verify_deleted = serializers.BooleanField(required=False, default=False)
    max_videos = serializers.IntegerField(required=False, min_value=1, max_value=500)


class TikTokBatchVerifySerializer(serializers.Serializer):
    """Payload opcional para verificación en lote de videos almacenados."""

    username = serializers.CharField(required=False, allow_blank=True, max_length=100)
    video_ids = serializers.ListField(
        child=serializers.CharField(max_length=64),
        required=False,
    )
    limit = serializers.IntegerField(required=False, min_value=1, max_value=200, default=50)


class TikTokScrapeRunSerializer(serializers.ModelSerializer):
    """Serializador de solo lectura para auditar ejecuciones del scraper."""

    class Meta:
        model = TikTokScrapeRun
        fields = [
            'id',
            'account_username',
            'profile_url',
            'trigger_type',
            'status',
            'scraper_strategy',
            'started_at',
            'finished_at',
            'videos_inspected',
            'new_videos_count',
            'existing_videos_skipped',
            'videos_marked_deleted',
            'stopped_early',
            'stopped_at_video_id',
            'newest_video_id',
            'newest_published_at',
            'error_message',
            'details',
        ]
        read_only_fields = fields
