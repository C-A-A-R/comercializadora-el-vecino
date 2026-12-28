import hashlib
import hmac
import secrets
import time
from datetime import datetime, timezone

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db.models import Q
from rest_framework import permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

User = get_user_model()


# ==============================================================================
# UTILIDADES DE SEGURIDAD: ANTI FUERZA BRUTA Y LLAVE DE DISPOSITIVO GERENCIAL
# ==============================================================================

def get_client_ip(request) -> str:
    xff = request.META.get('HTTP_X_FORWARDED_FOR', '')
    if xff:
        return xff.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR', '0.0.0.0') or '0.0.0.0'


def _rl_cache_key(scope: str, identifier: str) -> str:
    digest = hashlib.sha256(f"{scope}:{identifier}".encode('utf-8')).hexdigest()[:32]
    return f"auth_rl_{scope}_{digest}"


def rate_limit_status(scope: str, identifier: str) -> tuple[bool, int, int]:
    """Retorna (bloqueado, segundos_restantes, intentos_actuales)."""
    max_attempts = int(getattr(settings, 'AUTH_RATE_LIMIT_MAX_ATTEMPTS', 5))
    window = int(getattr(settings, 'AUTH_RATE_LIMIT_WINDOW_SECONDS', 900))
    now = int(time.time())
    data = cache.get(_rl_cache_key(scope, identifier)) or {}
    count = int(data.get('count', 0))
    reset_at = int(data.get('reset_at', 0))
    if reset_at <= now:
        return False, 0, 0
    if count >= max_attempts:
        return True, max(1, reset_at - now), count
    return False, 0, count


def rate_limit_record_failure(scope: str, identifier: str) -> tuple[int, int]:
    """Incrementa contador de fallos y retorna (intentos_restantes, segundos_hasta_reset)."""
    max_attempts = int(getattr(settings, 'AUTH_RATE_LIMIT_MAX_ATTEMPTS', 5))
    window = int(getattr(settings, 'AUTH_RATE_LIMIT_WINDOW_SECONDS', 900))
    now = int(time.time())
    ckey = _rl_cache_key(scope, identifier)
    data = cache.get(ckey) or {}
    reset_at = int(data.get('reset_at', 0))
    if reset_at <= now:
        count = 1
        reset_at = now + window
    else:
        count = int(data.get('count', 0)) + 1
    ttl = max(1, reset_at - now)
    cache.set(ckey, {'count': count, 'reset_at': reset_at}, timeout=ttl)
    remaining = max(0, max_attempts - count)
    return remaining, ttl


def rate_limit_clear(scope: str, identifier: str) -> None:
    cache.delete(_rl_cache_key(scope, identifier))


def _gate_signing_key() -> bytes:
    secret = getattr(settings, 'SECRET_KEY', '') or ''
    mgr_key = getattr(settings, 'MANAGER_ACCESS_KEY', '') or ''
    return hashlib.sha256(f"{secret}::ev-manager-gate::{mgr_key}".encode('utf-8')).digest()


def sign_manager_device_token(ttl_days: int | None = None) -> tuple[str, str]:
    days = int(ttl_days if ttl_days is not None else getattr(settings, 'MANAGER_DEVICE_TTL_DAYS', 365))
    expires_ts = int(time.time()) + (days * 86400)
    nonce = secrets.token_hex(12)
    payload = f"{expires_ts}.{nonce}"
    sig = hmac.new(_gate_signing_key(), payload.encode('utf-8'), hashlib.sha256).hexdigest()
    expires_iso = datetime.fromtimestamp(expires_ts, tz=timezone.utc).isoformat()
    return f"{payload}.{sig}", expires_iso


def verify_manager_device_token(token: str | None) -> tuple[bool, str | None]:
    """Verifica firma HMAC-SHA256 y expiración del token de dispositivo gerencial."""
    mgr_key = (getattr(settings, 'MANAGER_ACCESS_KEY', '') or '').strip()
    if not mgr_key:
        # En entorno local sin MANAGER_ACCESS_KEY definida no bloquea el desarrollo
        return True, None
    if not token or not isinstance(token, str):
        return False, None
    parts = token.strip().split('.')
    if len(parts) != 3:
        return False, None
    exp_str, nonce, sig = parts
    try:
        expires_ts = int(exp_str)
    except ValueError:
        return False, None
    if expires_ts <= int(time.time()):
        return False, None
    payload = f"{exp_str}.{nonce}"
    expected_sig = hmac.new(_gate_signing_key(), payload.encode('utf-8'), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(sig, expected_sig):
        return False, None
    expires_iso = datetime.fromtimestamp(expires_ts, tz=timezone.utc).isoformat()
    return True, expires_iso


def extract_device_token(request) -> str:
    return (
        request.META.get('HTTP_X_MANAGER_DEVICE')
        or request.headers.get('X-Manager-Device')
        or (request.data.get('device_token') if hasattr(request, 'data') and isinstance(request.data, dict) else '')
        or request.query_params.get('device_token', '')
        or ''
    ).strip()


def enforce_manager_gate_and_rate_limit(request, identifier: str = '') -> Response | None:
    """
    Valida anti fuerza bruta + Llave de Dispositivo Gerencial antes de autenticar.
    Retorna un Response (429 o 403) si debe bloquearse, o None si puede continuar.
    """
    ip = get_client_ip(request)
    blocked_ip, retry_ip, _ = rate_limit_status('login_ip', ip)
    if blocked_ip:
        mins = max(1, (retry_ip + 59) // 60)
        return Response(
            {
                'message': f'Demasiados intentos fallidos. Acceso bloqueado temporalmente por {mins} minuto(s).',
                'code': 'rate_limited',
                'retry_after_seconds': retry_ip,
            },
            status=status.HTTP_429_TOO_MANY_REQUESTS,
        )

    if identifier:
        blocked_id, retry_id, _ = rate_limit_status('login_id', f"{ip}:{identifier.lower()}")
        if blocked_id:
            mins = max(1, (retry_id + 59) // 60)
            return Response(
                {
                    'message': f'Demasiados intentos para esta cuenta. Intenta nuevamente en {mins} minuto(s).',
                    'code': 'rate_limited',
                    'retry_after_seconds': retry_id,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

    mgr_key = (getattr(settings, 'MANAGER_ACCESS_KEY', '') or '').strip()
    if mgr_key:
        device_token = extract_device_token(request)
        ok, _ = verify_manager_device_token(device_token)
        if not ok:
            rate_limit_record_failure('login_ip', ip)
            return Response(
                {
                    'message': 'Dispositivo no autorizado. Ingresa primero la Llave de Acceso Gerencial.',
                    'code': 'manager_gate_required',
                },
                status=status.HTTP_403_FORBIDDEN,
            )
    return None


# ==============================================================================
# ENDPOINTS DE AUTENTICACIÓN Y PUERTA GERENCIAL
# ==============================================================================

class ManagerGateVerifyView(APIView):
    """
    Valida la Llave Maestra de Gerencia (MANAGER_ACCESS_KEY en .env) y emite
    un token firmado de dispositivo autorizado por 365 días (1 año).
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        ip = get_client_ip(request)
        blocked, retry_after, _ = rate_limit_status('gate_ip', ip)
        if blocked:
            mins = max(1, (retry_after + 59) // 60)
            return Response(
                {
                    'message': f'Demasiados intentos con llave incorrecta. Intenta de nuevo en {mins} minuto(s).',
                    'code': 'rate_limited',
                    'retry_after_seconds': retry_after,
                },
                status=status.HTTP_429_TOO_MANY_REQUESTS,
            )

        expected_key = (getattr(settings, 'MANAGER_ACCESS_KEY', '') or '').strip()
        if not expected_key:
            token, expires_at = sign_manager_device_token()
            return Response(
                {
                    'success': True,
                    'gate_required': False,
                    'device_token': token,
                    'expires_at': expires_at,
                    'ttl_days': int(getattr(settings, 'MANAGER_DEVICE_TTL_DAYS', 365)),
                },
                status=status.HTTP_200_OK,
            )

        provided = str(request.data.get('access_key') or request.data.get('pin') or '').strip()
        if not provided or not hmac.compare_digest(provided, expected_key):
            remaining, retry_ttl = rate_limit_record_failure('gate_ip', ip)
            if remaining == 0:
                mins = max(1, (retry_ttl + 59) // 60)
                return Response(
                    {
                        'message': f'Llave inválida. Dispositivo bloqueado temporalmente por {mins} minuto(s).',
                        'code': 'rate_limited',
                        'retry_after_seconds': retry_ttl,
                    },
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
            return Response(
                {
                    'message': f'Llave de acceso gerencial incorrecta. Intentos restantes: {remaining}.',
                    'code': 'invalid_manager_key',
                    'attempts_remaining': remaining,
                },
                status=status.HTTP_403_FORBIDDEN,
            )

        rate_limit_clear('gate_ip', ip)
        remember = bool(request.data.get('remember', True))
        ttl_days = int(getattr(settings, 'MANAGER_DEVICE_TTL_DAYS', 365)) if remember else 1
        token, expires_at = sign_manager_device_token(ttl_days=ttl_days)
        return Response(
            {
                'success': True,
                'gate_required': True,
                'device_token': token,
                'expires_at': expires_at,
                'ttl_days': ttl_days,
                'message': 'Dispositivo gerencial verificado correctamente.',
            },
            status=status.HTTP_200_OK,
        )


class ManagerGateStatusView(APIView):
    """Consulta si el dispositivo actual posee un token de acceso gerencial vigente."""
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def get(self, request, *args, **kwargs):
        expected_key = (getattr(settings, 'MANAGER_ACCESS_KEY', '') or '').strip()
        if not expected_key:
            return Response({'gate_required': False, 'authorized': True, 'expires_at': None})
        token = extract_device_token(request)
        ok, expires_at = verify_manager_device_token(token)
        return Response({'gate_required': True, 'authorized': ok, 'expires_at': expires_at})


class LoginView(APIView):
    """
    Endpoint de autenticación JWT para Catálogo El Vecino.
    Protegido con rate limiting (5 intentos / 15 min) y Llave de Dispositivo Gerencial.
    """
    authentication_classes = []
    permission_classes = [permissions.AllowAny]

    def post(self, request, *args, **kwargs):
        data = request.data
        identifier = (data.get('username') or data.get('email') or data.get('identifier') or '').strip()
        password = data.get('password')

        guard_resp = enforce_manager_gate_and_rate_limit(request, identifier=identifier)
        if guard_resp is not None:
            return guard_resp

        if not identifier or not password:
            return Response(
                {'message': 'Debe proporcionar usuario/correo y contraseña.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ip = get_client_ip(request)

        # Búsqueda por username o correo (insensible a mayúsculas/minúsculas)
        user = User.objects.filter(
            Q(username__iexact=identifier) | Q(email__iexact=identifier),
            is_deleted=False,
        ).first()

        if user is None or not user.check_password(password):
            rem_ip, _ = rate_limit_record_failure('login_ip', ip)
            rem_id, _ = rate_limit_record_failure('login_id', f"{ip}:{identifier.lower()}")
            remaining = min(rem_ip, rem_id)
            msg = 'Credenciales inválidas. Verifique el usuario y la contraseña.'
            if remaining <= 2:
                msg += f' (Intentos restantes antes de bloqueo temporal: {remaining})'
            return Response(
                {'message': msg, 'attempts_remaining': remaining},
                status=status.HTTP_401_UNAUTHORIZED,
            )

        if not user.is_active:
            return Response(
                {'message': 'Esta cuenta de usuario se encuentra inactiva.'},
                status=status.HTTP_403_FORBIDDEN,
            )

        # Limpiar contadores al autenticar exitosamente
        rate_limit_clear('login_ip', ip)
        rate_limit_clear('login_id', f"{ip}:{identifier.lower()}")

        # Generar tokens JWT SimpleJWT
        refresh = RefreshToken.for_user(user)
        role = getattr(user, 'role', None) or ('super_admin' if user.is_superuser else 'admin')
        name = getattr(user, 'full_name', None) or user.get_full_name() or user.username
        can_access_admin = bool(getattr(user, 'can_access_django_admin', lambda: user.is_staff or user.is_superuser)())

        refresh['role'] = role
        refresh['name'] = name
        refresh['email'] = user.email
        refresh['username'] = user.username
        refresh['is_staff'] = user.is_staff
        refresh['is_superuser'] = user.is_superuser
        refresh['can_access_django_admin'] = can_access_admin

        access_token = str(refresh.access_token)

        user_data = {
            'id': user.id,
            'username': user.username,
            'name': name,
            'email': user.email,
            'role': role,
            'is_staff': user.is_staff,
            'is_superuser': user.is_superuser,
            'can_access_django_admin': can_access_admin,
        }

        return Response(
            {
                'success': True,
                'token': access_token,
                'access': access_token,
                'refresh': str(refresh),
                'user': user_data,
                'message': 'Autenticación exitosa.',
            },
            status=status.HTTP_200_OK,
        )


class CurrentUserView(APIView):
    """
    Endpoint para obtener la información del usuario autenticado actualmente vía JWT.
    """
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        user = request.user
        role = getattr(user, 'role', None) or ('super_admin' if user.is_superuser else 'admin')
        name = getattr(user, 'full_name', None) or user.get_full_name() or user.username
        can_access_admin = bool(getattr(user, 'can_access_django_admin', lambda: user.is_staff or user.is_superuser)())

        return Response({
            'id': user.id,
            'username': user.username,
            'name': name,
            'email': user.email,
            'role': role,
            'is_staff': user.is_staff,
            'is_superuser': user.is_superuser,
            'can_access_django_admin': can_access_admin,
        })
