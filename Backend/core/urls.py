from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from rest_framework import permissions
from drf_yasg.views import get_schema_view
from drf_yasg import openapi

schema_view = get_schema_view(
    openapi.Info(
        title="Catálogo El Vecino API",
        default_version='v1',
        description="Documentación de la API de Catálogo El Vecino (Productos, Categorías, Promociones y Combos)",
        terms_of_service="https://www.google.com/policies/terms/",
        contact=openapi.Contact(email="contacto@catalogoelvecino.com"),
        license=openapi.License(name="BSD License"),
    ),
    public=True,
    permission_classes=[permissions.AllowAny],
)

from apps.base.auth_views import (
    LoginView,
    CurrentUserView,
    ManagerGateVerifyView,
    ManagerGateStatusView,
)
from rest_framework_simplejwt.views import TokenRefreshView

urlpatterns = [
    path('admin/', admin.site.urls),

    # Authentication & Manager Gate Endpoints (JWT + Dispositivo Autorizado)
    path('api/auth/manager-gate/', ManagerGateVerifyView.as_view(), name='auth-manager-gate'),
    path('api/auth/manager-gate/status/', ManagerGateStatusView.as_view(), name='auth-manager-gate-status'),
    path('api/auth/login/', LoginView.as_view(), name='auth-login'),
    path('api/auth/refresh/', TokenRefreshView.as_view(), name='auth-refresh'),
    path('api/auth/me/', CurrentUserView.as_view(), name='auth-current-user'),
    path('api/token/', LoginView.as_view(), name='token-obtain-pair'),
    path('api/token/refresh/', TokenRefreshView.as_view(), name='token-refresh'),

    path('api/', include('apps.product.api.routers')),
    path('api/promotions/', include('apps.promotions.api.routers')),
    path('api/notifications/', include('apps.notifications.api.routers')),
    path('api/tiktok/', include('apps.tiktok.api.routers')),
    path('api/users/', include('apps.user.api.routers')),
    path('api/user/', include('apps.user.api.routers')),
]

if settings.DEBUG:
    # Documentación interactiva Swagger / Redoc expuesta únicamente en entorno local de desarrollo
    urlpatterns += [
        path('swagger<format>/', schema_view.without_ui(cache_timeout=0), name='schema-json'),
        path('swagger/', schema_view.with_ui('swagger', cache_timeout=0), name='schema-swagger-ui'),
        path('redoc/', schema_view.with_ui('redoc', cache_timeout=0), name='schema-redoc'),
    ]
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)
