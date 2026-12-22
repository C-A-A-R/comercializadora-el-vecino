from apps.base.report.services.services import BaseReportService
from apps.promotions.models import DiscountedPromotions, PromotionCombo


class PromotionReportService(BaseReportService):

    @staticmethod
    def _format_date(value):
        return value.strftime("%d/%m/%Y %H:%M") if value else "—"

    @staticmethod
    def _format_image(image_field):
        if not image_field:
            return ""
        try:
            return image_field.url
        except (AttributeError, ValueError):
            return str(image_field)

    @classmethod
    def promociones(cls, filters):
        qs = (
            DiscountedPromotions.objects.filter(is_deleted=False)
            .prefetch_related("promotion_products__product")
            .order_by("-start_date")
        )
        if filters.get("type") or filters.get("discounted_type"):
            qs = qs.filter(
                discounted_type=filters.get("discounted_type") or filters["type"]
            )
        if filters.get("active"):
            active_qs = [promotion for promotion in qs if promotion.is_active]
            qs = active_qs

        columns = [
            "ID", "Promoción", "Descripción", "Tipo", "Valor",
            "Inicio", "Fin", "Vigente", "Imagen",
            "Productos incluidos", "Fecha registro",
        ]
        rows = []
        for promotion in qs:
            products = [
                f"{item.product.product_name} ({item.promotional_price})"
                for item in promotion.promotion_products.all()
                if not item.is_deleted and not item.product.is_deleted
            ]
            rows.append([
                promotion.id,
                promotion.name,
                promotion.description or "",
                promotion.get_discounted_type_display(),
                float(promotion.discounted_value),
                cls._format_date(promotion.start_date),
                cls._format_date(promotion.end_date),
                "Sí" if promotion.is_active else "No",
                cls._format_image(promotion.image),
                " | ".join(products),
                cls._format_date(promotion.created_at),
            ])
        return cls.build_response("reporte_promociones", columns, rows)

    @classmethod
    def combos(cls, filters):
        qs = (
            PromotionCombo.objects.filter(is_deleted=False)
            .prefetch_related("combo_products__product")
            .order_by("-start_date", "name")
        )
        if filters.get("active"):
            qs = [combo for combo in qs if combo.is_active]

        columns = [
            "ID", "Combo", "Descripción", "Precio especial",
            "Valor original", "Ahorro", "Ahorro %",
            "Inicio", "Fin", "Vigente", "Imagen",
            "Productos del combo", "Fecha registro",
        ]
        rows = []
        for combo in qs:
            products = [
                f"{item.quantity}x {item.product.product_name} ({item.subtotal})"
                for item in combo.combo_products.all()
                if not item.is_deleted and not item.product.is_deleted
            ]
            rows.append([
                combo.id,
                combo.name,
                combo.description or "",
                float(combo.price),
                float(combo.original_total_price),
                float(combo.savings),
                float(combo.savings_percentage),
                cls._format_date(combo.start_date),
                cls._format_date(combo.end_date),
                "Sí" if combo.is_active else "No",
                cls._format_image(combo.image),
                " | ".join(products),
                cls._format_date(combo.created_at),
            ])
        return cls.build_response("reporte_promociones_combos", columns, rows)
