from rest_framework import serializers
from apps.product.models import (
    Category, Product, ProductFeature, SubCategory,
    ProductColorImage, ProductAngleImage, ProductReview,
    ProductViewLog
)


class CategorySerializer(serializers.ModelSerializer):
    """Serializador para el modelo Category."""

    sub_categories = serializers.SerializerMethodField()
    products_count = serializers.SerializerMethodField()

    def get_sub_categories(self, obj):
        if hasattr(obj, 'prefetched_active_sub_categories'):
            active_subs = obj.prefetched_active_sub_categories
        else:
            active_subs = obj.sub_categories.filter(is_deleted=False).order_by('sub_category_name')
        return [
            {
                'id': s.id,
                'sub_category_name': s.sub_category_name,
                'description': s.description or '',
            }
            for s in active_subs
        ]

    def get_products_count(self, obj):
        if hasattr(obj, 'annotated_products_count'):
            return obj.annotated_products_count
        return Product.objects.filter(
            is_deleted=False,
            sub_categories__category=obj,
        ).distinct().count()

    class Meta:
        model = Category
        fields = [
            'id', 'category_name', 'description', 'category_image',
            'sub_categories', 'products_count',
            'created_at', 'updated_at',
        ]
        read_only_fields = ['id', 'sub_categories', 'products_count', 'created_at', 'updated_at']

class SubCategorySerializer(serializers.ModelSerializer):
    """Serializador para el modelo SubCategory (relación N:1 hacia una única Category)."""

    category = serializers.PrimaryKeyRelatedField(
        queryset=Category.objects.filter(is_deleted=False)
    )
    category_name = serializers.CharField(source='category.category_name', read_only=True)
    category_detail = CategorySerializer(source='category', read_only=True)

    def to_internal_value(self, data):
        if hasattr(data, 'copy') and 'category' not in data and 'categories' in data:
            mutable = data.copy()
            raw_cats = mutable.getlist('categories') if hasattr(mutable, 'getlist') else mutable.get('categories')
            if isinstance(raw_cats, list):
                if len(raw_cats) > 1:
                    raise serializers.ValidationError({
                        'category': 'Una subcategoría solo puede pertenecer a una única categoría.'
                    })
                if len(raw_cats) == 1:
                    mutable['category'] = raw_cats[0]
            elif raw_cats not in (None, ''):
                mutable['category'] = raw_cats
            data = mutable
        return super().to_internal_value(data)

    class Meta:
        model = SubCategory
        fields = [
            'id',
            'category',
            'category_name',
            'category_detail',
            'sub_category_name',
            'description',
            'sub_category_image',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'category_name', 'category_detail', 'created_at', 'updated_at']


class ProductFeatureSerializer(serializers.ModelSerializer):
    """Serializador para el modelo ProductFeature (características del producto)."""

    class Meta:
        model = ProductFeature
        fields = ['id', 'feature_name', 'feature_value', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class ProductColorImageSerializer(serializers.ModelSerializer):
    """Serializador para el modelo ProductColorImage (imágenes por color)."""

    class Meta:
        model = ProductColorImage
        fields = ['id', 'color_image', 'color_hex', 'color_name', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class ProductAngleImageSerializer(serializers.ModelSerializer):
    """Serializador para el modelo ProductAngleImage (imágenes por ángulo)."""

    class Meta:
        model = ProductAngleImage
        fields = ['id', 'image', 'angle', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']


class ProductReviewSerializer(serializers.ModelSerializer):
    """Serializador de lectura para reseñas de productos."""

    customer_name = serializers.CharField(read_only=True)

    class Meta:
        model = ProductReview
        fields = ['id', 'customer_name', 'comment', 'sentiment_label', 'sentiment_confidence', 'is_visible', 'is_complaint', 'status', 'created_at']
        read_only_fields = ['id', 'sentiment_label', 'sentiment_confidence', 'created_at']


class ProductReviewCreateSerializer(serializers.Serializer):
    """Serializador para la creación de reseñas públicas."""

    customer_name = serializers.CharField(required=False, allow_blank=True, max_length=40, default=None)
    comment = serializers.CharField(
        min_length=3,
        max_length=2000,
        help_text='Texto del comentario/reseña sobre el producto.'
    )


class ProductFeatureDetailSerializer(ProductFeatureSerializer):
    """Serializador CRUD standalone para características de productos."""

    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.filter(is_deleted=False)
    )
    product_name = serializers.CharField(source='product.product_name', read_only=True)

    class Meta(ProductFeatureSerializer.Meta):
        fields = [
            'id', 'product', 'product_name',
            'feature_name', 'feature_value',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'product_name', 'created_at', 'updated_at']


class ProductColorImageDetailSerializer(ProductColorImageSerializer):
    """Serializador CRUD standalone para imágenes por color de productos."""

    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.filter(is_deleted=False)
    )
    product_name = serializers.CharField(source='product.product_name', read_only=True)

    class Meta(ProductColorImageSerializer.Meta):
        fields = [
            'id', 'product', 'product_name',
            'color_image', 'color_hex', 'color_name',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'product_name', 'created_at', 'updated_at']


class ProductAngleImageDetailSerializer(ProductAngleImageSerializer):
    """Serializador CRUD standalone para imágenes por ángulo de productos."""

    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.filter(is_deleted=False)
    )
    product_name = serializers.CharField(source='product.product_name', read_only=True)

    class Meta(ProductAngleImageSerializer.Meta):
        fields = [
            'id', 'product', 'product_name',
            'image', 'angle',
            'created_at', 'updated_at'
        ]
        read_only_fields = ['id', 'product_name', 'created_at', 'updated_at']


class ProductReviewDetailSerializer(ProductReviewSerializer):
    """Serializador CRUD standalone para reseñas de productos."""

    product = serializers.PrimaryKeyRelatedField(
        queryset=Product.objects.filter(is_deleted=False)
    )
    product_name = serializers.CharField(source='product.product_name', read_only=True)
    comment = serializers.CharField(
        min_length=3,
        max_length=2000,
        help_text='Texto del comentario/reseña sobre el producto.'
    )

    class Meta(ProductReviewSerializer.Meta):
        fields = [
            'id', 'product', 'product_name',
            'customer_name', 'comment', 'sentiment_label', 'sentiment_confidence', 'is_visible', 'is_complaint', 'status',
            'created_at', 'updated_at'
        ]
        read_only_fields = [
            'id', 'product_name', 'sentiment_label', 'sentiment_confidence',
            'created_at', 'updated_at'
        ]


class ProductViewLogSerializer(serializers.ModelSerializer):
    """Serializador de lectura para registros de vistas de productos."""

    product_name = serializers.CharField(source='product.product_name', read_only=True)

    class Meta:
        model = ProductViewLog
        fields = ['id', 'product', 'product_name', 'ip_address', 'created_at', 'updated_at']
        read_only_fields = ['id', 'product', 'product_name', 'ip_address', 'created_at', 'updated_at']


class SubCategorySummarySerializer(serializers.ModelSerializer):
    """Serializador ligero de subcategoría para incrustar en ProductSerializer."""

    category_name = serializers.CharField(source='category.category_name', read_only=True)

    class Meta:
        model = SubCategory
        fields = ['id', 'category', 'category_name', 'sub_category_name', 'description', 'sub_category_image']


class ProductSerializer(serializers.ModelSerializer):
    """
    Serializador para el modelo Product.
    Requiere al menos una subcategoría al registrar; las categorías se derivan de las subcategorías.
    """

    sub_categories = serializers.PrimaryKeyRelatedField(
        many=True,
        queryset=SubCategory.objects.filter(is_deleted=False, category__is_deleted=False),
        required=True,
        allow_empty=False,
        error_messages={
            'required': 'Debe asignar al menos una subcategoría al registrar un producto.',
            'empty': 'Debe asignar al menos una subcategoría al registrar un producto.',
        },
    )
    sub_categories_detail = serializers.SerializerMethodField()
    categories = serializers.SerializerMethodField()
    categories_detail = serializers.SerializerMethodField()
    category_detail = serializers.SerializerMethodField()
    features = serializers.SerializerMethodField()
    color_images = serializers.SerializerMethodField()
    angle_images = serializers.SerializerMethodField()
    negative_reviews_count = serializers.SerializerMethodField()
    positive_reviews_count = serializers.SerializerMethodField()
    has_complaints = serializers.SerializerMethodField()
    is_top_ranked = serializers.SerializerMethodField()

    def to_internal_value(self, data):
        if hasattr(data, 'copy'):
            mutable = data.copy()
            # Aceptar alias singular 'sub_category' -> 'sub_categories'
            if 'sub_categories' not in mutable and mutable.get('sub_category') not in (None, ''):
                val = mutable.get('sub_category')
                if hasattr(mutable, 'setlist'):
                    mutable.setlist('sub_categories', val if isinstance(val, list) else [val])
                else:
                    mutable['sub_categories'] = val if isinstance(val, list) else [val]
            # Ignorar 'categories' si un cliente legado lo envía: la categoría deriva de la subcategoría
            if 'categories' in mutable:
                if hasattr(mutable, '_mutable'):
                    mutable._mutable = True
                mutable.pop('categories', None)
            data = mutable
        return super().to_internal_value(data)

    def validate_sub_categories(self, value):
        if not value:
            raise serializers.ValidationError('Debe asignar al menos una subcategoría al producto.')
        return value

    def _get_active_subcategories(self, obj):
        return [
            s for s in obj.sub_categories.all()
            if not getattr(s, 'is_deleted', False)
            and getattr(s, 'category_id', None)
            and not getattr(s.category, 'is_deleted', False)
        ]

    def _get_derived_categories(self, obj):
        seen_ids = set()
        derived = []
        for sub in self._get_active_subcategories(obj):
            cat = sub.category
            if cat and cat.id not in seen_ids:
                seen_ids.add(cat.id)
                derived.append(cat)
        return derived

    def get_sub_categories_detail(self, obj):
        active_subcategories = [s for s in obj.sub_categories.all() if not getattr(s, 'is_deleted', False)]
        return SubCategorySummarySerializer(active_subcategories, many=True, context=self.context).data

    def get_categories(self, obj):
        return [cat.id for cat in self._get_derived_categories(obj)]

    def get_categories_detail(self, obj):
        return CategorySerializer(self._get_derived_categories(obj), many=True, context=self.context).data

    def get_category_detail(self, obj):
        derived = self._get_derived_categories(obj)
        if not derived:
            return None
        return CategorySerializer(derived[0], context=self.context).data

    def get_features(self, obj):
        active_features = [f for f in obj.features.all() if not getattr(f, 'is_deleted', False)]
        return ProductFeatureSerializer(active_features, many=True, context=self.context).data

    def get_color_images(self, obj):
        active_images = [img for img in obj.color_images.all() if not getattr(img, 'is_deleted', False)]
        return ProductColorImageSerializer(active_images, many=True, context=self.context).data

    def get_angle_images(self, obj):
        active_images = [img for img in obj.angle_images.all() if not getattr(img, 'is_deleted', False)]
        return ProductAngleImageSerializer(active_images, many=True, context=self.context).data

    def get_negative_reviews_count(self, obj):
        if hasattr(obj, 'negative_reviews_count'):
            return obj.negative_reviews_count
        return obj.reviews.filter(sentiment_label='negative', is_deleted=False).count()

    def get_positive_reviews_count(self, obj):
        if hasattr(obj, 'positive_reviews_count'):
            return obj.positive_reviews_count
        return obj.reviews.filter(sentiment_label='positive', is_deleted=False).count()

    def get_has_complaints(self, obj):
        neg_count = self.get_negative_reviews_count(obj)
        return neg_count > 0

    def get_is_top_ranked(self, obj):
        top_ids = self.context.get('top_5_product_ids')
        if top_ids is not None:
            return obj.id in top_ids
        return obj.is_feature_product or obj.ranking_score >= 0.70

    class Meta:
        model = Product
        fields = [
            'id',
            'categories',
            'categories_detail',
            'category_detail',
            'sub_categories',
            'sub_categories_detail',
            'product_name',
            'brand',
            'capacity',
            'voltage',
            'weight',
            'weight_type',
            'description',
            'is_feature_product',
            'price',
            'stock',
            'product_image',
            'product_video',
            'features',
            'color_images',
            'angle_images',
            'total_views',
            'sentiment_score',
            'ranking_score',
            'negative_reviews_count',
            'positive_reviews_count',
            'has_complaints',
            'is_top_ranked',
            'created_at',
            'updated_at'
        ]
        read_only_fields = [
            'id', 'categories', 'categories_detail', 'category_detail', 'sub_categories_detail',
            'total_views', 'sentiment_score', 'ranking_score',
            'negative_reviews_count', 'positive_reviews_count', 'has_complaints', 'is_top_ranked',
            'created_at', 'updated_at'
        ]

