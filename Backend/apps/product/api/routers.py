from django.urls import path
from rest_framework.routers import DefaultRouter
from apps.product.api.views import (
    CategoryViewSet,
    SubCategoryViewSet,
    ProductViewSet,
    ProductFeatureViewSet,
    ProductColorImageViewSet,
    ProductAngleImageViewSet,
    ProductReviewViewSet,
    ProductViewLogViewSet,
    FeaturedProductsAPIView,
    ExportCatalogPDFAPIView,
    ExportCatalogCountAPIView
)
from apps.product.api.dashboard_views import DashboardSummaryAPIView
from apps.product.report.views import ProductReportView

router = DefaultRouter()

router.register(r'categories', CategoryViewSet, basename='categories')
router.register(r'subcategories', SubCategoryViewSet, basename='subcategories')
router.register(r'sub-categories', SubCategoryViewSet, basename='sub-categories')
router.register(r'products', ProductViewSet, basename='products')
router.register(r'product-features', ProductFeatureViewSet, basename='product-features')
router.register(r'product-color-images', ProductColorImageViewSet, basename='product-color-images')
router.register(r'product-angle-images', ProductAngleImageViewSet, basename='product-angle-images')
router.register(r'product-reviews', ProductReviewViewSet, basename='product-reviews')
router.register(r'product-view-logs', ProductViewLogViewSet, basename='product-view-logs')

urlpatterns = [
    path('featured-products/', FeaturedProductsAPIView.as_view(), name='featured-products'),
    path('catalog/export-pdf/', ExportCatalogPDFAPIView.as_view(), name='export-catalog-pdf'),
    path('catalog/export-count/', ExportCatalogCountAPIView.as_view(), name='export-catalog-count'),
    path('products/catalog/export-pdf/', ExportCatalogPDFAPIView.as_view(), name='export-products-catalog-pdf'),
    path('dashboard/summary/', DashboardSummaryAPIView.as_view(), name='dashboard-summary'),
    path('products/statistics/dashboard/', DashboardSummaryAPIView.as_view(), name='products-statistics-dashboard'),
    path('reports/<str:report_type>/', ProductReportView.as_view(), name='products-report'),
    path('reportes/<str:report_type>/', ProductReportView.as_view(), name='productos-reporte'),
] + router.urls

