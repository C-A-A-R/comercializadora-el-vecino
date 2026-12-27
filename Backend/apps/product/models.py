import os
import uuid
from django.db import models
from apps.base.models import BaseModel
from apps.base.utils.images import rename_image_upload_to, compress_and_save_image
from apps.base.utils.videos import rename_video_upload_to, compress_and_save_video


class Category(BaseModel):
    """Modelo para representar las Categorías de productos."""

    category_name = models.CharField('Nombre de Categoría', max_length=150, unique=True)
    description = models.TextField('Descripción', null=True, blank=True)
    category_image = models.ImageField('Imagen de Categoría', upload_to=rename_image_upload_to, null=True, blank=True)

    class Meta:
        verbose_name = 'Categoría'
        verbose_name_plural = 'Categorías'
        ordering = ['category_name']

    def __str__(self):
        return self.category_name

    def save(self, *args, **kwargs):
        if self.category_image:
            compress_and_save_image(self.category_image)
        super().save(*args, **kwargs)

class SubCategory(BaseModel):
    """Modelo para representar las Sub Categorías (cada subcategoría pertenece a una única categoría)."""

    category = models.ForeignKey(
        Category,
        on_delete=models.CASCADE,
        related_name='sub_categories',
        verbose_name='Categoría',
    )
    sub_category_name = models.CharField('Nombre de Sub Categoría', max_length=150, unique=True)
    description = models.TextField('Descripción', null=True, blank=True)
    sub_category_image = models.ImageField('Imagen de Sub Categoría', upload_to=rename_image_upload_to, null=True, blank=True)

    class Meta:
        verbose_name = 'Sub Categoría'
        verbose_name_plural = 'Sub Categorías'
        ordering = ['sub_category_name']

    def __str__(self):
        if self.category_id:
            return f"{self.sub_category_name} ({self.category.category_name})"
        return self.sub_category_name

    def save(self, *args, **kwargs):
        if self.sub_category_image:
            compress_and_save_image(self.sub_category_image)
        super().save(*args, **kwargs)


class Product(BaseModel):
    """Modelo para representar los Productos."""

    sub_categories = models.ManyToManyField(
        SubCategory,
        related_name='products',
        verbose_name='Sub Categorías',
        blank=False
    )
    product_name = models.CharField('Nombre del Producto', max_length=200)
    brand = models.CharField('Marca', max_length=150, null=True, blank=True)
    capacity = models.CharField('Capacidad', max_length=100, null=True, blank=True, help_text='Ej. 1.5L, 500GB, 12kg, 60L')
    voltage = models.CharField('Voltaje', max_length=50, null=True, blank=True, help_text='Ej. 110V, 220V, 110V/220V')
    weight = models.DecimalField('Peso (kg)', max_digits=10, decimal_places=2, default=0, null=True, blank=True)
    weight_type = models.CharField('Tipo de Peso / Clasificación', max_length=100, null=True, blank=True, help_text='Ej. Neto, Bruto, Embalado')
    description = models.TextField('Descripción', null=True, blank=True)
    is_feature_product = models.BooleanField('Producto Destacado', default=False)
    price = models.DecimalField('Precio', max_digits=12, decimal_places=2, default=0)
    stock = models.PositiveIntegerField('Stock Disponible', default=0)
    product_image = models.ImageField('Imagen del Producto', upload_to=rename_image_upload_to, null=True, blank=True)
    product_video = models.FileField('Video del Producto', upload_to=rename_video_upload_to, null=True, blank=True)

    # ── Campos de analíticas ──
    total_views = models.PositiveIntegerField('Total de Vistas', default=0)
    sentiment_score = models.FloatField('Score de Sentimiento', default=0.0)
    ranking_score = models.FloatField('Score de Ranking', default=0.0)

    class Meta:
        verbose_name = 'Producto'
        verbose_name_plural = 'Productos'
        ordering = ['product_name']

    @property
    def categories(self):
        """Retorna las categorías activas derivadas a través de las subcategorías del producto."""
        if not self.pk:
            return Category.objects.none()
        return Category.objects.filter(
            is_deleted=False,
            sub_categories__products=self,
            sub_categories__is_deleted=False,
        ).distinct()

    @property
    def category(self):
        """Retorna la categoría principal derivada de la subcategoría del producto."""
        if not self.pk:
            return None
        first_sub = self.sub_categories.filter(is_deleted=False).select_related('category').first()
        if first_sub and first_sub.category and not getattr(first_sub.category, 'is_deleted', False):
            return first_sub.category
        return None

    def save(self, *args, **kwargs):
        if self.product_image:
            compress_and_save_image(self.product_image)
        if self.product_video:
            compress_and_save_video(self.product_video)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.product_name


class ProductFeature(BaseModel):
    """Modelo para representar las características o especificaciones técnicas de un producto."""

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='features',
        verbose_name='Producto'
    )
    feature_name = models.CharField('Nombre de la Característica', max_length=150, help_text='Ej. Material, Garantía, Eficiencia Energética')
    feature_value = models.CharField('Valor de la Característica', max_length=255, help_text='Ej. Acero Inoxidable, 1 Año, A++')

    class Meta:
        verbose_name = 'Característica de Producto'
        verbose_name_plural = 'Características de Productos'
        ordering = ['id']

    def __str__(self):
        return f"{self.feature_name}: {self.feature_value} - {self.product.product_name}"



class ProductColorImage(BaseModel):
    """Modelo para representar múltiples imágenes asociadas a un producto, asignando un color hexadecimal."""

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='color_images',
        verbose_name='Producto'
    )
    color_image = models.ImageField(
        'Imagen',
        upload_to=rename_image_upload_to,
        null=True,
        blank=True
    )
    color_hex = models.CharField(
        'Color Hexadecimal',
        max_length=7,
        default='#000000',
        help_text='Código de color hexadecimal (ej. #FF5733)'
    )
    color_name = models.CharField(
        'Nombre del Color',
        max_length=100,
        null=True,
        blank=True,
        help_text='Nombre del color asociado a la imagen (ej. Rojo, Azul, Verde)'
    )

    class Meta:
        verbose_name = 'Color de Producto'
        verbose_name_plural = 'Colores de los Productos'

    def save(self, *args, **kwargs):
        if self.color_image:
            compress_and_save_image(self.color_image)
        super().save(*args, **kwargs)

    def __str__(self):
        return f"Imagen ({self.color_hex}) - {self.product.product_name}"


class ProductAngleImage(BaseModel):
    """Modelo para representar imágenes de diferentes ángulos asociadas a un producto."""

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='angle_images',
        verbose_name='Producto'
    )
    image = models.ImageField(
        'Imagen del Ángulo',
        upload_to=rename_image_upload_to,
        null=True,
        blank=True
    )
    angle = models.CharField(
        'Ángulo / Vista',
        max_length=100,
        null=True,
        blank=True,
        help_text='Nombre o tipo de ángulo (ej. Frente, Lateral, Posterior, Detalle)'
    )

    class Meta:
        verbose_name = 'Ángulo de Producto'
        verbose_name_plural = 'Ángulos de Productos'
        ordering = ['id']

    def save(self, *args, **kwargs):
        if self.image:
            compress_and_save_image(self.image)
        super().save(*args, **kwargs)

    def __str__(self):
        angle_str = f" - {self.angle}" if self.angle else ""
        return f"Ángulo{angle_str} - {self.product.product_name}"


class ProductReview(BaseModel):
    """Modelo para almacenar reseñas de productos con clasificación de sentimiento."""

    SENTIMENT_CHOICES = [
        ('positive', 'Positivo'),
        ('neutral', 'Neutral'),
        ('negative', 'Negativo'),
    ]

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='reviews',
        verbose_name='Producto'
    )
    customer_name = models.CharField('Nombre del cliente', max_length=40, blank=True, null=True, default=None)
    comment = models.TextField('Comentario')
    sentiment_label = models.CharField(
        'Etiqueta de Sentimiento',
        max_length=10,
        choices=SENTIMENT_CHOICES,
        default='neutral'
    )
    sentiment_confidence = models.FloatField('Confianza del Sentimiento', default=0.0)
    is_visible = models.BooleanField('Visible públicamente', default=True)
    is_complaint = models.BooleanField('Es reclamo', default=False)
    status = models.CharField('Estado de moderación', max_length=20, choices=[('approved', 'Aprobado'), ('hidden', 'Oculto')], default='approved')

    class Meta:
        verbose_name = 'Reseña de Producto'
        verbose_name_plural = 'Reseñas de Productos'
        ordering = ['-created_at']

    def __str__(self):
        return f"Reseña ({self.sentiment_label}) - {self.product.product_name}"


class ProductViewLog(BaseModel):
    """Modelo para registrar vistas de productos con dirección IP."""

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='view_logs',
        verbose_name='Producto'
    )
    ip_address = models.GenericIPAddressField('Dirección IP', null=True, blank=True)

    class Meta:
        verbose_name = 'Registro de Vista'
        verbose_name_plural = 'Registros de Vistas'
        ordering = ['-created_at']

    def __str__(self):
        return f"Vista de {self.product.product_name} - {self.ip_address or 'IP desconocida'}"


class ProductQuoteLog(BaseModel):
    """Registro de clics de cotización por WhatsApp."""

    product = models.ForeignKey(
        Product,
        on_delete=models.CASCADE,
        related_name='quote_logs',
        verbose_name='Producto'
    )
    ip_address = models.GenericIPAddressField('Dirección IP', null=True, blank=True)

    class Meta:
        verbose_name = 'Registro de Cotización'
        verbose_name_plural = 'Registros de Cotizaciones'
        ordering = ['-created_at']

    def __str__(self):
        return f"Cotización de {self.product.product_name}"
