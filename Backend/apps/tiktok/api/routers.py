from django.urls import path
from rest_framework.routers import DefaultRouter

from apps.tiktok.api.api import (
    TikTokReelsListAPIView,
    TikTokScrapeRunViewSet,
    TikTokVideoViewSet,
)

router = DefaultRouter()
router.register(r'videos', TikTokVideoViewSet, basename='tiktok-videos')
router.register(r'runs', TikTokScrapeRunViewSet, basename='tiktok-runs')

urlpatterns = [
    path('reels/', TikTokReelsListAPIView.as_view(), name='tiktok-reels'),
] + router.urls
