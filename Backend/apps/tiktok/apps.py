from django.apps import AppConfig


class TiktokConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.tiktok'
    verbose_name = 'Catálogo de Videos TikTok'

    def ready(self):
        from apps.tiktok.services.scheduler import start_tiktok_scheduler
        start_tiktok_scheduler()
