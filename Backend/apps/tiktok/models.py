from django.db import models
from django.utils import timezone

from apps.base.models import BaseModel


class TikTokVideo(BaseModel):
    """
    Modelo para persistir los videos scrapeados de una cuenta de TikTok.
    Hereda de BaseModel para contar con borrado lógico (is_deleted, deleted_at),
    auditoría histórica (django-simple-history) y restauración automática.
    """

    video_id = models.CharField(
        'ID del Video en TikTok',
        max_length=64,
        unique=True,
        db_index=True,
        help_text='Identificador único del video en TikTok.'
    )
    account_username = models.CharField(
        'Usuario de TikTok',
        max_length=100,
        default='elvecinocom011',
        db_index=True,
        help_text='Nombre de usuario normalizado (sin @).'
    )
    author_handle = models.CharField(
        'Handle del Autor',
        max_length=100,
        default='@elvecinocom011'
    )
    author_name = models.CharField(
        'Nombre del Autor',
        max_length=150,
        blank=True,
        default=''
    )
    author_avatar_url = models.URLField(
        'Avatar del Autor',
        max_length=1000,
        blank=True,
        default=''
    )
    title = models.CharField(
        'Título',
        max_length=500,
        blank=True,
        default=''
    )
    description = models.TextField(
        'Descripción / Caption',
        blank=True,
        default=''
    )
    video_url = models.URLField(
        'URL del Video',
        max_length=1000
    )
    embed_url = models.URLField(
        'URL de Embed',
        max_length=1000,
        blank=True,
        default=''
    )
    thumbnail_url = models.URLField(
        'URL de Miniatura',
        max_length=1500,
        blank=True,
        default=''
    )
    dynamic_cover_url = models.URLField(
        'URL de Portada Dinámica',
        max_length=1500,
        blank=True,
        default=''
    )
    play_url = models.URLField(
        'URL de Reproducción Directa',
        max_length=1500,
        blank=True,
        default=''
    )
    duration = models.PositiveIntegerField(
        'Duración (segundos)',
        default=0
    )
    views_count = models.PositiveBigIntegerField('Vistas', default=0)
    likes_count = models.PositiveBigIntegerField('Me Gusta', default=0)
    comments_count = models.PositiveBigIntegerField('Comentarios', default=0)
    shares_count = models.PositiveBigIntegerField('Compartidos', default=0)
    saves_count = models.PositiveBigIntegerField('Guardados', default=0)
    is_pinned = models.BooleanField(
        'Fijado en Perfil',
        default=False,
        help_text='Indica si el video está fijado en la parte superior del perfil.'
    )
    published_at = models.DateTimeField(
        'Fecha de Publicación',
        null=True,
        blank=True,
        db_index=True
    )
    scraped_at = models.DateTimeField(
        'Última Sincronización',
        default=timezone.now
    )
    last_verified_at = models.DateTimeField(
        'Última Verificación de Disponibilidad',
        null=True,
        blank=True
    )
    unavailable_reason = models.CharField(
        'Motivo de Baja Lógica',
        max_length=255,
        blank=True,
        default=''
    )
    unavailable_reports_count = models.PositiveIntegerField(
        'Reportes de Error de Disponibilidad',
        default=0
    )
    raw_metadata = models.JSONField(
        'Metadatos Crudos',
        default=dict,
        blank=True
    )

    class Meta:
        verbose_name = 'Video de TikTok'
        verbose_name_plural = 'Videos de TikTok'
        ordering = ['-published_at', '-id']
        indexes = [
            models.Index(fields=['account_username', 'is_deleted', '-published_at']),
            models.Index(fields=['is_deleted', '-published_at']),
        ]

    def __str__(self):
        label = self.title or self.description or self.video_id
        return f"{self.author_handle} - {label[:60]}"

    def save(self, *args, **kwargs):
        if self.account_username:
            self.account_username = self.account_username.lstrip('@').strip().lower()
        if not self.author_handle and self.account_username:
            self.author_handle = f"@{self.account_username}"
        if self.video_id and not self.embed_url:
            self.embed_url = f"https://www.tiktok.com/embed/v2/{self.video_id}"
        if self.video_id and not self.video_url:
            username = self.account_username or 'elvecinocom011'
            self.video_url = f"https://www.tiktok.com/@{username}/video/{self.video_id}"
        if not self.title and self.description:
            first_line = self.description.strip().splitlines()[0]
            self.title = first_line[:497] + '...' if len(first_line) > 500 else first_line
        super().save(*args, **kwargs)

    def mark_unavailable(self, reason: str = 'video_unavailable', increment_report: bool = False):
        """
        Aplica borrado lógico cuando un video deja de existir en TikTok o falla en el frontend.
        """
        self.unavailable_reason = (reason or 'video_unavailable')[:255]
        self.last_verified_at = timezone.now()
        if increment_report:
            self.unavailable_reports_count = (self.unavailable_reports_count or 0) + 1
        self.delete()

    def restore_video(self):
        """Restaura un video previamente eliminado de forma lógica."""
        self.is_deleted = False
        self.deleted_at = None
        self.unavailable_reason = ''
        self.last_verified_at = timezone.now()
        self.save()


class TikTokScrapeRun(BaseModel):
    """
    Registro histórico de ejecuciones del scraper de TikTok.
    Permite auditar sincronizaciones automáticas cada 12 horas, ejecuciones manuales
    y verificar si el scraper se detuvo de forma incremental al hallar videos existentes.
    """

    TRIGGER_SCHEDULED = 'scheduled'
    TRIGGER_MANUAL = 'manual'
    TRIGGER_COMMAND = 'command'
    TRIGGER_CHOICES = [
        (TRIGGER_SCHEDULED, 'Automático (12h)'),
        (TRIGGER_MANUAL, 'Manual (API)'),
        (TRIGGER_COMMAND, 'Comando de Gestión'),
    ]

    STATUS_RUNNING = 'running'
    STATUS_SUCCESS = 'success'
    STATUS_PARTIAL = 'partial'
    STATUS_FAILED = 'failed'
    STATUS_CHOICES = [
        (STATUS_RUNNING, 'En Ejecución'),
        (STATUS_SUCCESS, 'Exitoso'),
        (STATUS_PARTIAL, 'Parcial'),
        (STATUS_FAILED, 'Fallido'),
    ]

    account_username = models.CharField(
        'Usuario de TikTok',
        max_length=100,
        default='elvecinocom011',
        db_index=True
    )
    profile_url = models.URLField('URL del Perfil', max_length=500)
    trigger_type = models.CharField(
        'Origen de Ejecución',
        max_length=20,
        choices=TRIGGER_CHOICES,
        default=TRIGGER_SCHEDULED
    )
    status = models.CharField(
        'Estado',
        max_length=20,
        choices=STATUS_CHOICES,
        default=STATUS_RUNNING,
        db_index=True
    )
    scraper_strategy = models.CharField(
        'Estrategia Utilizada',
        max_length=50,
        blank=True,
        default=''
    )
    started_at = models.DateTimeField('Inicio', default=timezone.now, db_index=True)
    finished_at = models.DateTimeField('Fin', null=True, blank=True)
    videos_inspected = models.PositiveIntegerField('Videos Inspeccionados', default=0)
    new_videos_count = models.PositiveIntegerField('Videos Nuevos Guardados', default=0)
    existing_videos_skipped = models.PositiveIntegerField('Videos Existentes Omitidos', default=0)
    videos_marked_deleted = models.PositiveIntegerField('Videos Eliminados Lógicamente', default=0)
    stopped_early = models.BooleanField(
        'Detención Incremental',
        default=False,
        help_text='Indica si el scraper se detuvo al encontrar videos ya almacenados en la BD.'
    )
    stopped_at_video_id = models.CharField(
        'Detenido en Video ID',
        max_length=64,
        blank=True,
        default=''
    )
    newest_video_id = models.CharField(
        'Video Más Reciente ID',
        max_length=64,
        blank=True,
        default=''
    )
    newest_published_at = models.DateTimeField(
        'Fecha del Video Más Reciente',
        null=True,
        blank=True
    )
    error_message = models.TextField('Detalle de Error', blank=True, default='')
    details = models.JSONField('Detalles Adicionales', default=dict, blank=True)

    class Meta:
        verbose_name = 'Ejecución de Scraper TikTok'
        verbose_name_plural = 'Ejecuciones de Scraper TikTok'
        ordering = ['-started_at', '-id']

    def __str__(self):
        return f"Scrape @{self.account_username} [{self.status}] - {self.started_at:%Y-%m-%d %H:%M}"
