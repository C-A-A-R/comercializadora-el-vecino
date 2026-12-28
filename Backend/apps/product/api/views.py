from django.db.models import Prefetch, F, Q, Count
from django.http import HttpResponse
from rest_framework import status, generics, permissions, filters
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework.decorators import action
from django_filters.rest_framework import DjangoFilterBackend

from apps.base.api import BaseViewSet
from apps.base.pagination import StandardResultsSetPagination
from apps.user.api.permisos import (
    IsAdmin,
    IsAdminOrReadOnly,
    IsAdminOrReadOnlyWithPublicCreate,
)
from apps.product.models import (
    Category,
    SubCategory,
    Product,
    ProductFeature,
    ProductColorImage,
    ProductAngleImage,
    ProductReview,
    ProductViewLog,
    ProductQuoteLog
)
from apps.product.api.serializers import (
    CategorySerializer,
    SubCategorySerializer,
    ProductSerializer,
    ProductFeatureDetailSerializer,
    ProductColorImageDetailSerializer,
    ProductAngleImageDetailSerializer,
    ProductReviewSerializer,
    ProductReviewCreateSerializer,
    ProductReviewDetailSerializer,
    ProductViewLogSerializer,
)
from apps.product.services.sentiment import classify_comment, is_meaningful_comment
from apps.product.services.scoring import recalculate_product_metrics
from apps.product.services.catalog_pdf import build_filtered_catalog_pdf


def _parse_catalog_ids(raw_values, parameter_name):
    """Convierte una lista separada por comas en IDs positivos o devuelve error 400."""
    if raw_values is None:
        return None

    values = raw_values if isinstance(raw_values, (list, tuple)) else [raw_values]
    ids = []
    try:
        for raw_value in values:
            ids.extend(int(item.strip()) for item in str(raw_value).split(',') if item.strip())
    except ValueError:
        raise ValidationError({parameter_name: "Indique IDs numéricos separados por comas."})

    if not ids or any(item <= 0 for item in ids):
        raise ValidationError({parameter_name: "Indique uno o más IDs positivos."})
    return list(dict.fromkeys(ids))


def _parse_catalog_boolean(request, parameter_name, default):
    raw_value = request.query_params.get(parameter_name)
    if raw_value is None:
        return default
    value = raw_value.strip().lower()
    if value in ('true', '1', 'yes', 'si', 'sí'):
        return True
    if value in ('false', '0', 'no'):
        return False
    raise ValidationError({parameter_name: "Use true/false, 1/0 o yes/no."})


def _get_client_ip(request):
    """Obtiene la dirección IP del cliente a partir de la petición."""
    x_forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR')
    if x_forwarded_for:
        ip = x_forwarded_for.split(',')[0].strip()
    else:
        ip = request.META.get('REMOTE_ADDR')
    return ip


class CategoryViewSet(BaseViewSet):
    """
    ViewSet para la gestión CRUD de Categorías.
    Soporta paginación, búsqueda por nombre/descripción y ordenamiento.
    Optimizado con prefetch_related y annotate para evitar consultas N+1.
    """
    serializer_class = CategorySerializer
    permission_classes = [IsAdminOrReadOnly]
    search_fields = ['category_name', 'description']
    ordering_fields = ['id', 'category_name', 'created_at']
    ordering = ['category_name']

    def get_queryset(self):
        active_subs = SubCategory.objects.filter(is_deleted=False).order_by('sub_category_name')
        return (
            Category.objects.filter(is_deleted=False)
            .prefetch_related(
                Prefetch(
                    'sub_categories',
                    queryset=active_subs,
                    to_attr='prefetched_active_sub_categories',
                )
            )
            .annotate(
                annotated_products_count=Count(
                    'sub_categories__products',
                    filter=Q(
                        sub_categories__is_deleted=False,
                        sub_categories__products__is_deleted=False,
                    ),
                    distinct=True,
                )
            )
        )


class SubCategoryViewSet(BaseViewSet):
    """
    ViewSet para la gestión CRUD de Subcategorías.
    Cada subcategoría pertenece a una única categoría (ForeignKey).
    Soporta paginación, filtrado por categoría (?category= / ?cat=),
    búsqueda por nombre/descripción/categoría, ordenamiento y borrado lógico.
    """
    serializer_class = SubCategorySerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ['category']
    search_fields = ['sub_category_name', 'description', 'category__category_name']
    ordering_fields = ['id', 'sub_category_name', 'created_at']
    ordering = ['sub_category_name']

    def get_queryset(self):
        queryset = SubCategory.objects.filter(
            is_deleted=False,
            category__is_deleted=False,
        ).select_related('category')
        if getattr(self, 'swagger_fake_view', False) or not self.request:
            return queryset

        cat_param = self.request.query_params.get('category') or self.request.query_params.get('cat')
        if cat_param and str(cat_param).strip().lower() not in ('', 'all', 'todas'):
            cat_str = str(cat_param).strip()
            if cat_str.isdigit():
                queryset = queryset.filter(category_id=int(cat_str))
            else:
                queryset = queryset.filter(category__category_name__iexact=cat_str)

        return queryset

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        if not serializer.is_valid():
            sub_name = (request.data.get('sub_category_name') or '').strip()
            if sub_name:
                soft_deleted = SubCategory.all_objects.filter(
                    sub_category_name=sub_name,
                    is_deleted=True,
                ).first()
                if soft_deleted:
                    restore_serializer = self.get_serializer(soft_deleted, data=request.data)
                    restore_serializer.is_valid(raise_exception=True)
                    instance = restore_serializer.save(is_deleted=False, deleted_at=None)
                    return Response(self.get_serializer(instance).data, status=status.HTTP_201_CREATED)
            serializer.is_valid(raise_exception=True)

        self.perform_create(serializer)
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)


class FeaturedProductsAPIView(generics.ListAPIView):
    """
    APIView dedicada para listar productos destacados (is_feature_product=True)
    con paginación y optimización de consultas SQL (prefetch).
    """
    serializer_class = ProductSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = StandardResultsSetPagination
    filter_backends = [DjangoFilterBackend, filters.SearchFilter, filters.OrderingFilter]
    search_fields = ['product_name', 'description', 'brand', 'sub_categories__sub_category_name']
    ordering_fields = ['id', 'product_name', 'price', 'created_at']

    def get_queryset(self):
        return Product.objects.filter(is_deleted=False, is_feature_product=True).prefetch_related(
            Prefetch('sub_categories', queryset=SubCategory.objects.filter(is_deleted=False).select_related('category')),
            Prefetch('features', queryset=ProductFeature.objects.filter(is_deleted=False)),
            Prefetch('color_images', queryset=ProductColorImage.objects.filter(is_deleted=False)),
            Prefetch('angle_images', queryset=ProductAngleImage.objects.filter(is_deleted=False))
        )


class ExportCatalogPDFAPIView(APIView):
    """
    APIView independiente para generar y descargar el catálogo de productos en PDF.
    
    Acepta parámetros GET opcionales para filtrar el catálogo:
    - category / cat: ID o nombre de categoría (a través de sub_categories__category)
    - sub_category / subcat: ID o nombre de subcategoría
    - min_price: Precio mínimo (>=)
    - max_price: Precio máximo (<=)
    - min_score: Score de ranking mínimo (>=)
    - is_featured / featured: Filtrar productos destacados (true/false)
    - brand: Filtrar por marca
    - search / q: Búsqueda por texto en nombre o descripción
    - ordering: Campo de ordenación (default: '-ranking_score')
    - category_ids / exclude_category_ids: IDs de categorías separados por comas
    - product_ids: IDs de productos separados por comas
    - include_prices, include_index, include_category_headers: Opciones booleanas
    - include_subcategory_headers: Agrega una hoja encabezado por subcategoría
    """
    permission_classes = [permissions.AllowAny]

    def _build_queryset(self, request):
        status_param = (request.query_params.get('status') or 'active').strip().lower()
        include_inactive = (request.query_params.get('include_inactive') or '').strip().lower() in ('true', '1', 'yes')

        if status_param == 'all' or include_inactive:
            base_qs = Product.all_objects.all()
        elif status_param == 'inactive':
            base_qs = Product.all_objects.filter(is_deleted=True)
        elif status_param in ('en stock', 'in_stock', 'instock', 'available'):
            base_qs = Product.objects.filter(is_deleted=False, stock__gt=0)
        elif status_param in ('agotado', 'out_of_stock', 'outstock', 'unavailable'):
            base_qs = Product.objects.filter(is_deleted=False, stock__lte=0)
        else:
            base_qs = Product.objects.filter(is_deleted=False)

        queryset = base_qs.prefetch_related(
            Prefetch('sub_categories', queryset=SubCategory.objects.filter(is_deleted=False).select_related('category')),
            Prefetch('features', queryset=ProductFeature.objects.filter(is_deleted=False)),
            Prefetch('color_images', queryset=ProductColorImage.objects.filter(is_deleted=False)),
            Prefetch('angle_images', queryset=ProductAngleImage.objects.filter(is_deleted=False))
        )

        category_ids = _parse_catalog_ids(request.query_params.get('category_ids'), 'category_ids')
        excluded_category_ids = _parse_catalog_ids(
            request.query_params.get('exclude_category_ids'),
            'exclude_category_ids'
        )
        product_ids = _parse_catalog_ids(request.query_params.get('product_ids'), 'product_ids')
        if category_ids is not None:
            queryset = queryset.filter(
                sub_categories__category_id__in=category_ids,
                sub_categories__is_deleted=False,
                sub_categories__category__is_deleted=False
            )
        if excluded_category_ids is not None:
            queryset = queryset.exclude(
                sub_categories__category_id__in=excluded_category_ids,
                sub_categories__is_deleted=False,
                sub_categories__category__is_deleted=False
            )
        if product_ids is not None:
            queryset = queryset.filter(id__in=product_ids)

        # 1. Filtro de categoría (derivado de sub_categories -> category) y subcategoría
        cat_param = request.query_params.get('category') or request.query_params.get('cat')
        if cat_param and str(cat_param).strip().lower() not in ('', 'all', 'todas'):
            cat_str = str(cat_param).strip()
            if cat_str.isdigit():
                queryset = queryset.filter(sub_categories__category_id=int(cat_str), sub_categories__is_deleted=False)
            else:
                queryset = queryset.filter(sub_categories__category__category_name__iexact=cat_str, sub_categories__is_deleted=False)

        sub_cat_param = request.query_params.get('sub_category') or request.query_params.get('subcat')
        if sub_cat_param and str(sub_cat_param).strip().lower() not in ('', 'all', 'todas'):
            sub_str = str(sub_cat_param).strip()
            if sub_str.isdigit():
                queryset = queryset.filter(sub_categories__id=int(sub_str), sub_categories__is_deleted=False)
            else:
                queryset = queryset.filter(sub_categories__sub_category_name__iexact=sub_str, sub_categories__is_deleted=False)

        # 2. Filtros de precio
        min_price = request.query_params.get('min_price')
        if min_price:
            try:
                queryset = queryset.filter(price__gte=float(min_price))
            except ValueError:
                pass

        max_price = request.query_params.get('max_price')
        if max_price:
            try:
                queryset = queryset.filter(price__lte=float(max_price))
            except ValueError:
                pass

        # 3. Filtro de ranking score
        min_score = request.query_params.get('min_score')
        if min_score:
            try:
                queryset = queryset.filter(ranking_score__gte=float(min_score))
            except ValueError:
                pass

        # 4. Filtro de destacados
        featured_param = request.query_params.get('is_featured') or request.query_params.get('featured')
        if featured_param is not None:
            is_feat = featured_param.lower() in ('true', '1', 'yes')
            queryset = queryset.filter(is_feature_product=is_feat)

        # 5. Filtro de marca
        brand_param = request.query_params.get('brand')
        if brand_param:
            queryset = queryset.filter(brand__icontains=brand_param)

        # 6. Búsqueda por texto
        search_param = request.query_params.get('search') or request.query_params.get('q')
        if search_param:
            queryset = queryset.filter(
                Q(product_name__icontains=search_param) |
                Q(description__icontains=search_param) |
                Q(brand__icontains=search_param)
            )

        # 7. Ordenamiento
        ordering = request.query_params.get('ordering', '-ranking_score')
        valid_orderings = [
            'ranking_score', '-ranking_score',
            'price', '-price',
            'created_at', '-created_at',
            'product_name', '-product_name',
            'total_views', '-total_views',
            'id', '-id'
        ]
        if ordering in valid_orderings:
            queryset = queryset.order_by(ordering)
        else:
            queryset = queryset.order_by('-ranking_score')

        queryset = queryset.distinct()
        return queryset

    def get(self, request, *args, **kwargs):
        queryset = self._build_queryset(request)

        # 8. Generar PDF binario
        include_prices = _parse_catalog_boolean(request, 'include_prices', False)
        include_index = _parse_catalog_boolean(request, 'include_index', True)
        include_category_headers = _parse_catalog_boolean(
            request,
            'include_category_headers',
            True
        )
        subcategory_headers_param = (
            request.query_params.get('include_subcategory_headers')
            or request.query_params.get('subcategory_headers')
            or request.query_params.get('include_subcategories_as_headers')
        )
        if subcategory_headers_param is None:
            include_subcategory_headers = False
        else:
            subcategory_headers_value = subcategory_headers_param.strip().lower()
            if subcategory_headers_value in ('true', '1', 'yes', 'si', 'sí'):
                include_subcategory_headers = True
            elif subcategory_headers_value in ('false', '0', 'no'):
                include_subcategory_headers = False
            else:
                raise ValidationError({
                    'include_subcategory_headers':
                    "Use true/false, 1/0 o yes/no."
                })
        pdf_bytes = build_filtered_catalog_pdf(
            queryset,
            include_prices=include_prices,
            include_index=include_index,
            include_category_headers=include_category_headers,
            include_subcategory_headers=include_subcategory_headers
        )

        # 9. Responder como archivo descargable
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response['Content-Disposition'] = 'attachment; filename="catalogo_el_vecino.pdf"'
        return response


class ExportCatalogCountAPIView(ExportCatalogPDFAPIView):
    """Retorna el conteo exacto de productos que coinciden con los filtros de exportación."""
    permission_classes = [permissions.AllowAny]

    def get(self, request, *args, **kwargs):
        queryset = self._build_queryset(request)
        return Response({'count': queryset.count()}, status=status.HTTP_200_OK)



class ProductViewSet(BaseViewSet):
    """
    ViewSet para la gestión CRUD de Productos.
    - Requiere subcategoría al registrar; la categoría se obtiene mediante sub_categories__category.
    - Soporta filtrado por categoría, subcategoría, destacado, marca, voltaje.
    - Soporta búsqueda por texto en nombre, descripción, marca, capacidad, voltaje, peso y relaciones.
    - Soporta ordenamiento por precio, fecha, nombre, marca, ranking_score y total_views.
    - Responde por defecto con paginación optimizada sin cuellos de botella (evita N+1 con prefetch).
    """
    serializer_class = ProductSerializer
    permission_classes = [IsAdminOrReadOnly]
    filterset_fields = ['sub_categories', 'is_feature_product', 'brand', 'voltage']
    search_fields = [
        'product_name',
        'description',
        'brand',
        'capacity',
        'voltage',
        'weight_type',
        'sub_categories__sub_category_name',
        'sub_categories__category__category_name',
    ]
    ordering_fields = [
        'id', 'product_name', 'price', 'created_at', 'brand',
        'ranking_score', 'total_views', 'sentiment_score'
    ]
    ordering = ['-id']

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if getattr(self, 'swagger_fake_view', False):
            context['top_5_product_ids'] = set()
            return context
        top_5_ids = list(
            Product.objects.filter(is_deleted=False)
            .order_by('-ranking_score', '-total_views')
            .values_list('id', flat=True)[:5]
        )
        context['top_5_product_ids'] = set(top_5_ids)
        return context

    def _parse_category_filter(self, params):
        cat_param = params.get('category') or params.get('cat') or params.get('categories')
        if cat_param and str(cat_param).strip().lower() not in ('', 'all', 'todas'):
            return str(cat_param).strip()
        return None

    def _parse_subcategory_filter(self, params):
        sub_param = params.get('sub_category') or params.get('subcat')
        if sub_param and str(sub_param).strip().lower() not in ('', 'all', 'todas'):
            return str(sub_param).strip()
        return None

    def _filter_products_by_taxonomy(self, queryset, params):
        cat_param = self._parse_category_filter(params)
        if cat_param:
            if cat_param.isdigit():
                queryset = queryset.filter(
                    sub_categories__category_id=int(cat_param),
                    sub_categories__is_deleted=False,
                )
            else:
                queryset = queryset.filter(
                    sub_categories__category__category_name__iexact=cat_param,
                    sub_categories__is_deleted=False,
                )

        sub_cat_param = self._parse_subcategory_filter(params)
        if sub_cat_param:
            if sub_cat_param.isdigit():
                queryset = queryset.filter(
                    sub_categories__id=int(sub_cat_param),
                    sub_categories__is_deleted=False,
                )
            else:
                queryset = queryset.filter(
                    sub_categories__sub_category_name__iexact=sub_cat_param,
                    sub_categories__is_deleted=False,
                )

        return queryset

    def get_queryset(self):
        params = self.request.query_params if self.request else {}
        status_param = str(params.get('status') or 'active').strip().lower()
        if status_param == 'all':
            base_qs = Product.all_objects.all()
        elif status_param == 'inactive':
            base_qs = Product.all_objects.filter(is_deleted=True)
        elif status_param in ('en stock', 'in_stock', 'instock', 'available'):
            base_qs = Product.objects.filter(is_deleted=False, stock__gt=0)
        elif status_param in ('agotado', 'out_of_stock', 'outstock', 'unavailable'):
            base_qs = Product.objects.filter(is_deleted=False, stock__lte=0)
        else:
            base_qs = Product.objects.filter(is_deleted=False)

        queryset = base_qs.annotate(
            negative_reviews_count=Count('reviews', filter=Q(reviews__sentiment_label='negative', reviews__is_deleted=False), distinct=True),
            positive_reviews_count=Count('reviews', filter=Q(reviews__sentiment_label='positive', reviews__is_deleted=False), distinct=True)
        ).prefetch_related(
            Prefetch(
                'sub_categories',
                queryset=SubCategory.objects.filter(is_deleted=False).select_related('category')
            ),
            Prefetch('features', queryset=ProductFeature.objects.filter(is_deleted=False)),
            Prefetch('color_images', queryset=ProductColorImage.objects.filter(is_deleted=False)),
            Prefetch('angle_images', queryset=ProductAngleImage.objects.filter(is_deleted=False))
        )

        if getattr(self, 'swagger_fake_view', False) or not self.request:
            return queryset.distinct()

        queryset = self._filter_products_by_taxonomy(queryset, params)

        raw_ids = params.get('ids') or params.get('product_ids')
        if raw_ids:
            try:
                ids = [
                    int(value.strip())
                    for value in str(raw_ids).split(',')
                    if value.strip()
                ]
                if ids:
                    queryset = queryset.filter(id__in=ids)
            except ValueError:
                pass

        min_price = params.get('min_price')
        if min_price not in (None, ''):
            try:
                queryset = queryset.filter(price__gte=float(min_price))
            except ValueError:
                pass

        max_price = params.get('max_price')
        if max_price not in (None, ''):
            try:
                queryset = queryset.filter(price__lte=float(max_price))
            except ValueError:
                pass

        return queryset.distinct()

    @action(detail=False, methods=['get'], url_path='filters-metadata')
    def filters_metadata(self, request, *args, **kwargs):
        """
        Retorna metadatos completos del catálogo (total global, categorías,
        subcategorías y marcas con conteos reales calculados a través de SubCategory -> Category).
        """
        base_products = Product.objects.filter(is_deleted=False)
        total_products = base_products.count()

        cat_param = self._parse_category_filter(request.query_params)

        categories_qs = Category.objects.filter(is_deleted=False).annotate(
            products_count=Count(
                'sub_categories__products',
                filter=Q(sub_categories__is_deleted=False, sub_categories__products__is_deleted=False),
                distinct=True,
            )
        ).order_by('category_name')

        categories_data = [
            {
                'id': cat.id,
                'category_name': cat.category_name,
                'name': cat.category_name,
                'description': cat.description or '',
                'category_image': cat.category_image.url if cat.category_image else '',
                'products_count': cat.products_count,
            }
            for cat in categories_qs
        ]

        subcategories_qs = SubCategory.objects.filter(
            is_deleted=False,
            category__is_deleted=False,
        ).select_related('category')

        if cat_param:
            if cat_param.isdigit():
                subcategories_qs = subcategories_qs.filter(category_id=int(cat_param))
            else:
                subcategories_qs = subcategories_qs.filter(category__category_name__iexact=cat_param)

        subcategories_qs = subcategories_qs.annotate(
            products_count=Count('products', filter=Q(products__is_deleted=False), distinct=True)
        ).order_by('sub_category_name')

        subcategories_data = [
            {
                'id': sub.id,
                'sub_category_name': sub.sub_category_name,
                'name': sub.sub_category_name,
                'category': sub.category_id,
                'category_name': sub.category.category_name if sub.category_id else '',
                'categories': [sub.category_id] if sub.category_id else [],
                'products_count': sub.products_count,
            }
            for sub in subcategories_qs
        ]

        scoped_products = self._filter_products_by_taxonomy(base_products, request.query_params)
        brands_qs = (
            scoped_products
            .exclude(brand__isnull=True)
            .exclude(brand__exact='')
            .values('brand')
            .annotate(products_count=Count('id', distinct=True))
            .order_by('brand')
        )
        brands_data = [
            {
                'name': item['brand'].strip(),
                'value': item['brand'],
                'products_count': item['products_count'],
            }
            for item in brands_qs
            if item['brand'] and item['brand'].strip()
        ]

        return Response({
            'total_products': total_products,
            'filtered_products_count': scoped_products.distinct().count(),
            'categories': categories_data,
            'subcategories': subcategories_data,
            'brands': brands_data,
        }, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='lookup', permission_classes=[IsAdmin])
    def lookup(self, request, *args, **kwargs):
        """
        Endpoint ligero para selectores del Panel Admin (Combos y Promociones).
        Retorna todos los productos activos en una sola consulta SQL sin N+1 (<200ms).
        """
        from django.conf import settings

        media_url = getattr(settings, 'MEDIA_URL', '/media/')
        rows = (
            Product.objects.filter(is_deleted=False)
            .order_by('product_name', 'id')
            .values('id', 'product_name', 'brand', 'price', 'product_image')
        )
        results = []
        for row in rows:
            img_path = row.get('product_image') or ''
            if img_path and not img_path.startswith(('http://', 'https://', '/')):
                img_url = f"{media_url.rstrip('/')}/{img_path.lstrip('/')}"
            else:
                img_url = img_path
            results.append({
                'id': row['id'],
                'product_name': row['product_name'],
                'brand': row['brand'] or '',
                'price': float(row['price'] or 0),
                'product_image': img_url,
            })
        return Response({'count': len(results), 'results': results}, status=status.HTTP_200_OK)

    @action(detail=False, methods=['get'], url_path='featured')
    def featured(self, request, *args, **kwargs):
        """Endpoint dentro del ViewSet para listar solo productos destacados."""
        featured_products = self.get_queryset().filter(is_feature_product=True)
        page = self.paginate_queryset(featured_products)
        if page is not None:
            serializer = self.get_serializer(page, many=True)
            return self.get_paginated_response(serializer.data)
        serializer = self.get_serializer(featured_products, many=True)
        return Response(serializer.data, status=status.HTTP_200_OK)

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)

        include_param = (
            request.query_params.get('include_info') or
            request.query_params.get('include_extra') or
            request.query_params.get('include_metadata') or
            request.query_params.get('include_categories_and_types') or
            request.query_params.get('extra_info')
        )

        if include_param is not None and include_param.lower() in ['true', '1', 'yes', '']:
            categories = Category.objects.filter(is_deleted=False)
            categories_serializer = CategorySerializer(categories, many=True)

            custom_data = {
                'pagination_data': response.data if isinstance(response.data, dict) else None,
                'products': response.data.get('results', response.data) if isinstance(response.data, dict) else response.data,
                'categories': categories_serializer.data,
            }
            return Response(custom_data, status=status.HTTP_200_OK)

        return response

    def retrieve(self, request, *args, **kwargs):
        response = super().retrieve(request, *args, **kwargs)

        include_param = (
            request.query_params.get('include_info') or
            request.query_params.get('include_extra') or
            request.query_params.get('include_metadata') or
            request.query_params.get('include_categories_and_types') or
            request.query_params.get('extra_info')
        )

        if include_param is not None and include_param.lower() in ['true', '1', 'yes', '']:
            categories = Category.objects.filter(is_deleted=False)
            categories_serializer = CategorySerializer(categories, many=True)

            custom_data = {
                'product': response.data,
                'categories': categories_serializer.data,
            }
            return Response(custom_data, status=status.HTTP_200_OK)

        return response

    @action(detail=True, methods=['post'], url_path='view', permission_classes=[permissions.AllowAny])
    def register_view(self, request, pk=None):
        """Registra una vista atómica del producto y recalcula métricas."""
        product = self.get_object()
        ProductViewLog.objects.create(
            product=product,
            ip_address=_get_client_ip(request)
        )
        Product.all_objects.filter(id=product.id).update(total_views=F('total_views') + 1)
        product.refresh_from_db(fields=['total_views'])
        recalculate_product_metrics(product.id)
        return Response({'total_views': product.total_views}, status=status.HTTP_200_OK)

    @action(detail=True, methods=['post'], url_path='quote', permission_classes=[permissions.AllowAny])
    def register_quote(self, request, pk=None):
        """Registra una cotización iniciada desde el producto."""
        product = self.get_object()
        ProductQuoteLog.objects.create(
            product=product,
            ip_address=_get_client_ip(request)
        )
        recalculate_product_metrics(product.id)
        return Response({'quoted': True, 'product_id': product.id}, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['get', 'post'], url_path='reviews', permission_classes=[permissions.AllowAny])
    def reviews(self, request, pk=None):
        """
        GET: Lista solo reseñas positivas (público).
        POST: Crea una reseña con análisis de sentimiento automático (público).
        """
        product = self.get_object()

        if request.method == 'GET':
            reviews_qs = ProductReview.objects.filter(
                product=product,
                is_visible=True,
                is_deleted=False
            ).order_by('-created_at')

            page = self.paginate_queryset(reviews_qs)
            if page is not None:
                serializer = ProductReviewSerializer(page, many=True)
                return self.get_paginated_response(serializer.data)

            serializer = ProductReviewSerializer(reviews_qs, many=True)
            return Response(serializer.data, status=status.HTTP_200_OK)
        else:
            serializer = ProductReviewCreateSerializer(data=request.data)
            serializer.is_valid(raise_exception=True)

            comment_text = serializer.validated_data['comment']
            customer_name = (serializer.validated_data.get('customer_name') or '').strip()
            sentiment_result = classify_comment(comment_text)
            if not is_meaningful_comment(comment_text):
                sentiment_result = {'label': 'neutral', 'score': 0.5}

            review = ProductReview.objects.create(
                product=product,
                customer_name=customer_name,
                comment=comment_text,
                sentiment_label=sentiment_result['label'],
                sentiment_confidence=sentiment_result['score'],
                is_visible=is_meaningful_comment(comment_text)
            )

            recalculate_product_metrics(product.id)
            return Response(
                ProductReviewSerializer(review).data,
                status=status.HTTP_201_CREATED
            )


class BaseProductRelatedViewSet(BaseViewSet):
    """
    Clase base para ViewSets CRUD de recursos dependientes de Product.
    Filtra registros y productos padres activos evitando N+1 con select_related.
    """
    permission_classes = [IsAdminOrReadOnly]
    ordering_fields = ['id', 'created_at', 'updated_at']
    ordering = ['-id']

    def get_queryset(self):
        model = self.get_serializer_class().Meta.model
        return model.objects.filter(
            is_deleted=False,
            product__is_deleted=False,
        ).select_related('product')


class ProductFeatureViewSet(BaseProductRelatedViewSet):
    """ViewSet CRUD para características de productos (/api/product-features/)."""

    serializer_class = ProductFeatureDetailSerializer
    filterset_fields = ['product']
    search_fields = ['feature_name', 'feature_value', 'product__product_name']
    ordering_fields = ['id', 'feature_name', 'created_at']
    ordering = ['id']


class ProductColorImageViewSet(BaseProductRelatedViewSet):
    """ViewSet CRUD para imágenes por color de productos (/api/product-color-images/)."""

    serializer_class = ProductColorImageDetailSerializer
    filterset_fields = ['product', 'color_hex']
    search_fields = ['color_name', 'color_hex', 'product__product_name']
    ordering_fields = ['id', 'color_name', 'created_at']
    ordering = ['id']


class ProductAngleImageViewSet(BaseProductRelatedViewSet):
    """ViewSet CRUD para imágenes por ángulo de productos (/api/product-angle-images/)."""

    serializer_class = ProductAngleImageDetailSerializer
    filterset_fields = ['product', 'angle']
    search_fields = ['angle', 'product__product_name']
    ordering_fields = ['id', 'angle', 'created_at']
    ordering = ['id']


class ProductReviewViewSet(BaseProductRelatedViewSet):
    """
    ViewSet CRUD para reseñas de productos (/api/product-reviews/).
    Clasifica el sentimiento automáticamente y recalcula el ranking del producto.
    """

    serializer_class = ProductReviewDetailSerializer
    permission_classes = [IsAdminOrReadOnlyWithPublicCreate]
    filterset_fields = ['product', 'sentiment_label']
    search_fields = ['comment', 'product__product_name']
    ordering_fields = ['id', 'sentiment_confidence', 'created_at']
    ordering = ['-created_at', '-id']

    def _save_and_score_review(self, serializer, comment_text):
        sentiment_result = classify_comment(comment_text)
        meaningful = is_meaningful_comment(comment_text)
        review = serializer.save(
            sentiment_label='neutral' if not meaningful else sentiment_result['label'],
            sentiment_confidence=0.5 if not meaningful else sentiment_result['score'],
            is_visible=meaningful,
        )
        recalculate_product_metrics(review.product_id)

    def perform_create(self, serializer):
        self._save_and_score_review(serializer, serializer.validated_data['comment'])

    def perform_update(self, serializer):
        comment_text = serializer.validated_data.get('comment', serializer.instance.comment)
        sentiment_result = classify_comment(comment_text)
        meaningful = is_meaningful_comment(comment_text)
        review = serializer.save(
            sentiment_label='neutral' if not meaningful else sentiment_result['label'],
            sentiment_confidence=0.5 if not meaningful else sentiment_result['score'],
        )
        recalculate_product_metrics(review.product_id)

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        product_id = instance.product_id
        response = super().destroy(request, *args, **kwargs)
        if response.status_code in (status.HTTP_200_OK, status.HTTP_204_NO_CONTENT):
            recalculate_product_metrics(product_id)
        return response


class ProductViewLogViewSet(BaseProductRelatedViewSet):
    """
    ViewSet de solo lectura para registros de vistas de productos (/api/product-view-logs/).
    Restringido a administradores para proteger las direcciones IP de los visitantes.
    """

    permission_classes = [IsAdmin]
    serializer_class = ProductViewLogSerializer
    http_method_names = ['get', 'head', 'options']
    filterset_fields = ['product', 'ip_address']
    search_fields = ['ip_address', 'product__product_name']
    ordering_fields = ['id', 'ip_address', 'created_at']
    ordering = ['-id']
