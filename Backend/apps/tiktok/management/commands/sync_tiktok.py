from django.core.management.base import BaseCommand

from apps.tiktok.models import TikTokScrapeRun
from apps.tiktok.services.sync_service import sync_tiktok_videos


class Command(BaseCommand):
    help = 'Ejecuta el scraper incremental de TikTok para almacenar nuevos videos y verificar bajas.'

    def add_arguments(self, parser):
        parser.add_argument(
            '--username',
            type=str,
            default=None,
            help='Usuario de TikTok a scrapear (por defecto el configurado en settings, ej. elvecinocom011).',
        )
        parser.add_argument(
            '--full',
            action='store_true',
            default=True,
            help='Realiza un escaneo completo sin detenerse al encontrar videos existentes en la BD.',
        )
        parser.add_argument(
            '--incremental',
            action='store_true',
            help='Usa el corte incremental optimizado en lugar del barrido completo.',
        )
        parser.add_argument(
            '--verify-deleted',
            action='store_true',
            help='Verifica también los videos activos en BD y aplica borrado lógico a los que dejaron de existir.',
        )
        parser.add_argument(
            '--max-videos',
            type=int,
            default=None,
            help='Límite máximo de videos a inspeccionar en esta ejecución.',
        )

    def handle(self, *args, **options):
        username = options.get('username')
        full_sync = not bool(options.get('incremental', False))
        verify_deleted = bool(options.get('verify_deleted', False))
        max_videos = options.get('max_videos')

        self.stdout.write(self.style.NOTICE('Iniciando sincronización incremental de TikTok...'))
        result = sync_tiktok_videos(
            username=username,
            trigger_type=TikTokScrapeRun.TRIGGER_COMMAND,
            full_sync=full_sync,
            verify_deleted=verify_deleted,
            max_videos=max_videos,
        )

        if result.get('status') == 'failed':
            self.stderr.write(
                self.style.ERROR(
                    f"Error en sincronización de @{result.get('account_username')}: {result.get('error')}"
                )
            )
            return

        self.stdout.write(
            self.style.SUCCESS(
                f"Sincronización finalizada (@{result.get('account_username')} - {result.get('status')}):\n"
                f"  - Estrategia: {result.get('scraper_strategy')}\n"
                f"  - Videos inspeccionados: {result.get('videos_inspected', 0)}\n"
                f"  - Videos nuevos guardados: {result.get('new_videos_count', 0)}\n"
                f"  - Existentes omitidos: {result.get('existing_videos_skipped', 0)}\n"
                f"  - Detención temprana (optimizada): {result.get('stopped_early', False)}\n"
                f"  - Videos borrados lógicamente: {result.get('videos_marked_deleted', 0)}"
            )
        )
