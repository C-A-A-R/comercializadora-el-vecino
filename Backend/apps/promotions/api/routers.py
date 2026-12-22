from rest_framework.routers import DefaultRouter
from django.urls import path
from apps.promotions.api.api import DiscountedPromotionsViewSet, PromotionComboViewSet
from apps.promotions.api.promtions_images_views import PromotionlImagesView
from apps.promotions.report.views import PromotionReportView

urlpatterns = [
    path('promotions-images/', PromotionlImagesView.as_view(), name='promotionsimage'),
    path('reports/<str:report_type>/', PromotionReportView.as_view(), name='promotions-report'),
    path('reportes/<str:report_type>/', PromotionReportView.as_view(), name='promociones-reporte'),
]

router = DefaultRouter()
router.register(r'discounted-promotions', DiscountedPromotionsViewSet, basename='discountedpromotions')
router.register(r'combos', PromotionComboViewSet, basename='promotioncombos')

urlpatterns += router.urls
