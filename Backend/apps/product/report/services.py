from apps.base.report.services.services import BaseReportService
from apps.product.models import Category, SubCategory, Product


class ProductReportService(BaseReportService):

    @staticmethod
    def _format_date(value):
        return value.strftime("%d/%m/%Y") if value else "—"

    @staticmethod
    def _format_image(image_field):
        if not image_field:
            return ""
        try:
            return image_field.url
        except (AttributeError, ValueError):
            return str(image_field)

    @classmethod
    def productos(cls, filters):
        qs = (
            Product.objects.filter(is_deleted=False)
            .prefetch_related(
                "sub_categories__category",
                "features",
                "color_images",
                "angle_images",
            )
        )

        if filters.get("category") or filters.get("category_id"):
            category_id = filters.get("category_id") or filters.get("category")
            qs = qs.filter(sub_categories__category_id=category_id)
        if filters.get("subcategory") or filters.get("subcategory_id"):
            subcategory_id = filters.get("subcategory_id") or filters.get("subcategory")
            qs = qs.filter(sub_categories_id=subcategory_id)
        if filters.get("brand"):
            qs = qs.filter(brand__icontains=filters["brand"].strip())
        if filters.get("featured"):
            qs = qs.filter(is_feature_product=filters["featured"].lower() in ("1", "true", "yes", "si"))

        qs = qs.distinct().order_by("product_name")
        columns = [
            "ID", "Producto", "Marca", "Categorías", "Subcategorías",
            "Capacidad", "Voltaje", "Peso", "Tipo de peso",
            "Descripción", "Precio", "Destacado", "Especificaciones",
            "Imagen principal", "Vistas", "Score ranking", "Fecha registro",
        ]
        rows = []
        for product in qs:
            subcategories = [
                sub for sub in product.sub_categories.all()
                if not sub.is_deleted and not sub.category.is_deleted
            ]
            categories = []
            for subcategory in subcategories:
                if subcategory.category.category_name not in categories:
                    categories.append(subcategory.category.category_name)
            specifications = "; ".join(
                f"{feature.feature_name}: {feature.feature_value}"
                for feature in product.features.all()
                if not feature.is_deleted
            )
            rows.append([
                product.id,
                product.product_name,
                product.brand or "",
                " | ".join(categories),
                " | ".join(sub.sub_category_name for sub in subcategories),
                product.capacity or "",
                product.voltage or "",
                str(product.weight) if product.weight is not None else "",
                product.weight_type or "",
                product.description or "",
                float(product.price),
                "Sí" if product.is_feature_product else "No",
                specifications,
                cls._format_image(product.product_image),
                product.total_views,
                product.ranking_score,
                cls._format_date(product.created_at),
            ])
        return cls.build_response("reporte_productos", columns, rows)

    @classmethod
    def categorias_subcategorias(cls, filters):
        categories = (
            Category.objects.filter(is_deleted=False)
            .prefetch_related("sub_categories")
            .order_by("category_name")
        )
        columns = [
            "ID categoría", "Categoría", "Descripción categoría",
            "Imagen categoría", "ID subcategoría", "Subcategoría",
            "Descripción subcategoría", "Imagen subcategoría",
            "Productos activos",
        ]
        rows = []
        for category in categories:
            subcategories = [
                sub for sub in category.sub_categories.all()
                if not sub.is_deleted
            ]
            if not subcategories:
                rows.append([
                    category.id, category.category_name, category.description or "",
                    cls._format_image(category.category_image),
                    "", "", "", "", 0,
                ])
                continue
            for subcategory in subcategories:
                rows.append([
                    category.id,
                    category.category_name,
                    category.description or "",
                    cls._format_image(category.category_image),
                    subcategory.id,
                    subcategory.sub_category_name,
                    subcategory.description or "",
                    cls._format_image(subcategory.sub_category_image),
                    subcategory.products.filter(is_deleted=False).count(),
                ])
        return cls.build_response(
            "reporte_categorias_subcategorias",
            columns,
            rows,
        )
