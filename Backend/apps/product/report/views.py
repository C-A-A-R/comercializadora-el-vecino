from rest_framework.exceptions import NotFound

from apps.base.report.views.base_export_view import BaseExportView
from apps.base.report.constantes import REPORT_FORMAT_PDF, REPORT_FORMAT_EXCEL
from apps.product.report.services import ProductReportService
from apps.user.api.permisos import IsAdmin


class ProductReportView(BaseExportView):
    permission_classes = [IsAdmin]

    REPORTS = {
        "productos": ProductReportService.productos,
        "categorias-subcategorias": ProductReportService.categorias_subcategorias,
        "categorias_subcategorias": ProductReportService.categorias_subcategorias,
    }
    TITLES = {
        "productos": "REPORTE DE PRODUCTOS",
        "categorias-subcategorias": "REPORTE DE CATEGORIAS Y SUBCATEGORIAS",
        "categorias_subcategorias": "REPORTE DE CATEGORIAS Y SUBCATEGORIAS",
    }

    def get(self, request, report_type):
        report_function = self.REPORTS.get(report_type)
        if not report_function:
            raise NotFound(
                f"Tipo de reporte '{report_type}' no encontrado."
            )

        report_format = request.query_params.get("tipo", REPORT_FORMAT_EXCEL).lower()
        report_data = report_function(request.query_params)
        exporter = self.get_exporter(report_format)

        if report_format == REPORT_FORMAT_PDF:
            return exporter.export(
                filename=report_data["filename"],
                title=self.TITLES[report_type],
                columns=report_data["columns"],
                rows=report_data["rows"],
            )

        if report_format == REPORT_FORMAT_EXCEL:
            return exporter.export(
                filename=report_data["filename"],
                title=self.TITLES[report_type],
                tables=[{
                    "title": self.TITLES[report_type],
                    "columns": report_data["columns"],
                    "rows": report_data["rows"],
                }],
            )

        return exporter.export(
            filename=report_data["filename"],
            columns=report_data["columns"],
            rows=report_data["rows"],
        )
