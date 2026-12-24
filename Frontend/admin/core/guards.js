import { STORAGE_KEYS, ROLES } from './constants.js';

const DEVICE_TOKEN_KEY = 'ev_manager_device_token';
const PRIVATE_PORTAL_SLUG = 'acceso-gerencia-ev26/';

function getApiBaseUrl() {
  if (typeof window !== 'undefined' && window.CONFIG?.API_BASE_URL) {
    return window.CONFIG.API_BASE_URL.replace(/\/+$/, '');
  }
  if (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')) {
    return 'http://localhost:8000/api';
  }
  return 'https://api.comercializadoraelvecino.com/api';
}

function parseJwt(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64)
        .split('')
        .map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

function getRootRedirect(relativePath) {
  if (window.location.pathname.includes('/Frontend/')) {
    return window.location.pathname.replace(/\/admin\/.*$/, `/${relativePath}`);
  }
  return `../${relativePath}`;
}

export const AuthGuard = {
  getToken() {
    const token =
      sessionStorage.getItem(STORAGE_KEYS.AUTH_TOKEN) ||
      localStorage.getItem(STORAGE_KEYS.AUTH_TOKEN) ||
      sessionStorage.getItem('auth_token') ||
      localStorage.getItem('auth_token') ||
      sessionStorage.getItem('el_vecino_jwt_token') ||
      localStorage.getItem('el_vecino_jwt_token');

    return (token && token !== 'null' && token !== 'undefined') ? token : null;
  },

  hasAuthorizedDevice() {
    const dt = localStorage.getItem(DEVICE_TOKEN_KEY) || sessionStorage.getItem(DEVICE_TOKEN_KEY);
    return Boolean(dt && dt !== 'null' && dt !== 'undefined');
  },

  clearSession() {
    const keys = [
      STORAGE_KEYS.AUTH_TOKEN,
      STORAGE_KEYS.USER_DATA,
      'auth_token',
      'user_info',
      'el_vecino_jwt_token',
      'el_vecino_user',
    ];
    keys.forEach(k => {
      try {
        localStorage.removeItem(k);
        sessionStorage.removeItem(k);
      } catch {}
    });
  },

  redirectUnauthorized(reason = '') {
    // Si el dispositivo ya fue autorizado por Gerencia, vuelve al portal gerencial;
    // si es un tercero sin llave, redirige silenciosamente a la tienda pública sin delatar la URL privada.
    if (this.hasAuthorizedDevice()) {
      const qs = reason ? `?redirect=admin&error=${encodeURIComponent(reason)}` : '?redirect=admin';
      window.location.replace(getRootRedirect(`${PRIVATE_PORTAL_SLUG}${qs}`));
    } else {
      window.location.replace(getRootRedirect('index.html'));
    }
  },

  isAuthenticated() {
    const token = this.getToken();
    if (!token) return false;
    const payload = parseJwt(token);
    if (!payload) return false;
    if (payload.exp && payload.exp <= Math.floor(Date.now() / 1000)) {
      this.clearSession();
      return false;
    }
    return true;
  },

  getUser() {
    const rawUser =
      sessionStorage.getItem(STORAGE_KEYS.USER_DATA) ||
      localStorage.getItem(STORAGE_KEYS.USER_DATA) ||
      sessionStorage.getItem('user_info') ||
      localStorage.getItem('user_info') ||
      sessionStorage.getItem('el_vecino_user') ||
      localStorage.getItem('el_vecino_user');

    if (!rawUser || rawUser === 'null' || rawUser === 'undefined') return null;

    try {
      if (typeof rawUser === 'object') return rawUser;
      return JSON.parse(rawUser);
    } catch {
      return null;
    }
  },

  isAdminUser(user) {
    return Boolean(
      user && (
        user.role === 'admin' ||
        user.role === 'ADMIN' ||
        user.role === 'super_admin' ||
        Boolean(user.is_staff) ||
        Boolean(user.is_superuser)
      )
    );
  },

  checkAccess(requiredRole = ROLES.ADMIN) {
    if (!this.isAuthenticated()) {
      this.redirectUnauthorized('session_expired');
      return false;
    }

    const user = this.getUser();
    if (requiredRole === 'admin' || requiredRole === ROLES.ADMIN) {
      if (!this.isAdminUser(user)) {
        this.clearSession();
        this.redirectUnauthorized('unauthorized');
        return false;
      }
    } else if (requiredRole && user?.role && user.role !== requiredRole) {
      return false;
    }

    return true;
  },

  /**
   * Valida el JWT en tiempo real contra el backend (/api/auth/me/) para evitar
   * accesos con tokens revocados, expirados o manipulados en localStorage.
   */
  async verifySessionWithServer() {
    if (!this.checkAccess(ROLES.ADMIN)) {
      return false;
    }
    const token = this.getToken();
    try {
      const res = await fetch(`${getApiBaseUrl()}/auth/me/`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        this.clearSession();
        this.redirectUnauthorized('session_expired');
        return false;
      }
      const user = await res.json();
      if (!this.isAdminUser(user)) {
        this.clearSession();
        this.redirectUnauthorized('unauthorized');
        return false;
      }
      const serialized = JSON.stringify(user);
      localStorage.setItem(STORAGE_KEYS.USER_DATA, serialized);
      sessionStorage.setItem(STORAGE_KEYS.USER_DATA, serialized);
      return true;
    } catch (err) {
      console.error('[AuthGuard] Error validando sesión con el servidor:', err);
      this.clearSession();
      this.redirectUnauthorized('session_expired');
      return false;
    }
  }
};
