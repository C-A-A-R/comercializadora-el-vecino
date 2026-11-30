from django.contrib import admin
from apps.base.admin import BaseAdmin
from apps.tiktok.models import TikTokVideo, TikTokScrapeRun


@admin.register(TikTokVideo)
class TikTokVideoAdmin(BaseAdmin):
    """Administración de videos de TikTok con borrado lógico heredado de BaseAdmin."""

    list_display = (
        'video_id',
        'account_username',
        'short_title',
        'views_count',
        'likes_count',
        'is_pinned',
        'published_at',
        'scraped_at',
    )
    list_filter = ('account_username', 'is_pinned', 'published_at', 'scraped_at')
    search_fields = ('video_id', 'title', 'description', 'author_handle', 'author_name')
    readonly_fields = (
        'video_id',
        'scraped_at',
        'last_verified_at',
        'unavailable_reports_count',
        'created_at',
        'updated_at',
        'deleted_at',
    )
    ordering = ('-published_at', '-id')
    actions = ['mark_unavailable_action']

    @admin.display(description='Título')
    def short_title(self, obj):
        text = obj.title or obj.description or obj.video_id
        return text[:60] + '...' if len(text) > 60 else text

    @admin.action(description='Marcar seleccionados como no disponibles (borrado lógico)')
    def mark_unavailable_action(self, request, queryset):
        count = 0
        for video in queryset:
            video.mark_unavailable(reason='admin_marked_unavailable')
            count += 1
        self.message_user(request, f"{count} video(s) eliminados lógicamente.")


@admin.register(TikTokScrapeRun)
class TikTokScrapeRunAdmin(BaseAdmin):
    """Historial de ejecuciones del scraper de TikTok."""

    list_display = (
        'account_username',
        'trigger_type',
        'status',
        'scraper_strategy',
        'new_videos_count',
        'existing_videos_skipped',
        'stopped_early',
        'started_at',
        'finished_at',
    )
    list_filter = ('status', 'trigger_type', 'stopped_early', 'account_username')
    search_fields = ('account_username', 'stopped_at_video_id', 'newest_video_id', 'error_message')
    readonly_fields = (
        'started_at',
        'finished_at',
        'created_at',
        'updated_at',
        'deleted_at',
    )
    ordering = ('-started_at', '-id')
