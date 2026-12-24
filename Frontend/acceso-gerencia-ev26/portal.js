/**
 * portal.js - Portal Gerencial Privado con Doble Barrera (Llave de Dispositivo + JWT)
 */

const DEVICE_TOKEN_KEY = 'ev_manager_device_token';

function getStoredDeviceToken() {
  return localStorage.getItem(DEVICE_TOKEN_KEY) || sessionStorage.getItem(DEVICE_TOKEN_KEY) || '';
}

function setStoredDeviceToken(token, remember = true) {
  localStorage.removeItem(DEVICE_TOKEN_KEY);
  sessionStorage.removeItem(DEVICE_TOKEN_KEY);
  if (remember) {
    localStorage.setItem(DEVICE_TOKEN_KEY, token);
  } else {
    sessionStorage.setItem(DEVICE_TOKEN_KEY, token);
  }
}

function clearStoredDeviceToken() {
  localStorage.removeItem(DEVICE_TOKEN_KEY);
  sessionStorage.removeItem(DEVICE_TOKEN_KEY);
}

function getApiBase() {
  return (window.CONFIG?.API_BASE_URL || 'https://api.comercializadoraelvecino.com/api').replace(/\/+$/, '');
}

function getAdminUrl() {
  return '../admin/index.html';
}

function showAlert(message, type = 'warning') {
  const box = document.getElementById('portalAlertBox');
  if (!box) return;
  if (!message) {
    box.style.display = 'none';
    box.innerHTML = '';
    return;
  }
  const styles = type === 'error'
    ? 'bg-red-500/15 border-red-500/40 text-red-200'
    : 'bg-amber-500/15 border-amber-400/40 text-amber-200';
  box.style.display = 'block';
  box.innerHTML = `
    <div class="p-3 rounded-xl border text-xs leading-relaxed flex items-start gap-2 ${styles}">
      <span class="material-symbols-outlined text-[18px] shrink-0">${type === 'error' ? 'gpp_bad' : 'info'}</span>
      <span>${message}</span>
    </div>
  `;
}

async function initPortal() {
  const gateForm = document.getElementById('gateForm');
  const loginForm = document.getElementById('loginForm');
  const loadingEl = document.getElementById('gateLoadingState');
  const heading = document.getElementById('portalHeading');
  const subheading = document.getElementById('portalSubheading');
  const sessionStatusBox = document.getElementById('sessionStatusBox');

  const managerKeyInput = document.getElementById('managerKeyInput');
  const rememberDeviceCheck = document.getElementById('rememberDeviceCheck');
  const btnGateSubmit = document.getElementById('btnGateSubmit');
  const btnToggleGateKey = document.getElementById('btnToggleGateKey');
  const gateKeyIcon = document.getElementById('gateKeyIcon');

  const emailInput = document.getElementById('loginEmail');
  const passwordInput = document.getElementById('loginPassword');
  const btnTogglePassword = document.getElementById('btnTogglePassword');
  const passwordIcon = document.getElementById('passwordToggleIcon');
  const submitBtn = document.getElementById('btnLoginSubmit');
  const btnRevokeDevice = document.getElementById('btnRevokeDevice');
  const deviceBadgeRow = document.getElementById('deviceBadgeRow');
  const deviceBadgeText = document.getElementById('deviceBadgeText');

  // Mensajes contextuales desde query params
  const params = new URLSearchParams(window.location.search);
  const errParam = params.get('error');
  if (errParam === 'session_expired') {
    showAlert('Tu sesión ha expirado. Inicia sesión nuevamente para continuar.', 'warning');
  } else if (errParam === 'idle_timeout') {
    showAlert('La sesión se cerró automáticamente tras 30 minutos de inactividad por seguridad.', 'warning');
  } else if (errParam === 'unauthorized') {
    showAlert('Tu cuenta no posee permisos administrativos activos.', 'error');
  }

  function showGateStage() {
    if (loadingEl) loadingEl.style.display = 'none';
    if (loginForm) loginForm.style.display = 'none';
    if (gateForm) gateForm.style.display = 'block';
    if (heading) heading.textContent = 'Verificación de Dispositivo';
    if (subheading) subheading.textContent = 'Ingresa la Llave de Acceso Gerencial para desbloquear el portal.';
    setTimeout(() => managerKeyInput?.focus(), 60);
  }

  function showLoginStage(gateRequired = true, expiresAt = null) {
    if (loadingEl) loadingEl.style.display = 'none';
    if (gateForm) gateForm.style.display = 'none';
    if (loginForm) loginForm.style.display = 'block';
    if (heading) heading.textContent = 'Portal Gerencial';
    if (subheading) subheading.textContent = 'Autenticación JWT cifrada para administradores autorizados.';
    if (deviceBadgeRow) {
      deviceBadgeRow.style.display = gateRequired ? 'flex' : 'none';
      if (expiresAt && deviceBadgeText) {
        const expDate = new Date(expiresAt).toLocaleDateString('es-VE');
        deviceBadgeText.textContent = `Equipo autorizado hasta ${expDate}`;
      }
    }
    setTimeout(() => emailInput?.focus(), 60);
  }

  // Toggle visibilidad llave gerencial
  btnToggleGateKey?.addEventListener('click', () => {
    const isPass = managerKeyInput.type === 'password';
    managerKeyInput.type = isPass ? 'text' : 'password';
    if (gateKeyIcon) gateKeyIcon.textContent = isPass ? 'visibility_off' : 'visibility';
  });

  // Toggle visibilidad contraseña
  btnTogglePassword?.addEventListener('click', () => {
    const isPass = passwordInput.type === 'password';
    passwordInput.type = isPass ? 'text' : 'password';
    if (passwordIcon) passwordIcon.textContent = isPass ? 'visibility_off' : 'visibility';
  });

  // Revocar autorización del dispositivo actual
  btnRevokeDevice?.addEventListener('click', () => {
    clearStoredDeviceToken();
    window.AuthService?.logout();
    if (sessionStatusBox) sessionStatusBox.style.display = 'none';
    showAlert('Autorización revocada en este navegador. Se volverá a pedir la llave gerencial.', 'warning');
    showGateStage();
  });

  // Paso 0: Verificar estado del Gate en el servidor
  try {
    const devToken = getStoredDeviceToken();
    const res = await fetch(`${getApiBase()}/auth/manager-gate/status/`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(devToken ? { 'X-Manager-Device': devToken } : {}),
      },
    });
    const statusData = await res.json();
    if (!statusData.gate_required || statusData.authorized) {
      showLoginStage(Boolean(statusData.gate_required), statusData.expires_at);
    } else {
      clearStoredDeviceToken();
      showGateStage();
    }
  } catch (err) {
    console.error('[portal.js] Error verificando estado de puerta gerencial:', err);
    showGateStage();
  }

  // Verificar si ya existe una sesión JWT válida contra el backend (/api/auth/me/)
  if (window.AuthService && window.AuthService.isAuthenticated()) {
    try {
      const token = window.AuthService.getToken();
      const meRes = await fetch(`${getApiBase()}/auth/me/`, {
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
      });
      if (meRes.ok) {
        const me = await meRes.json();
        if (sessionStatusBox) {
          sessionStatusBox.style.display = 'block';
          sessionStatusBox.innerHTML = `
            <div class="p-4 rounded-xl bg-blue-500/10 border border-blue-500/30 text-xs text-white mb-4">
              <div class="flex items-center justify-between gap-2">
                <div>
                  <div class="text-cyan-400 font-bold uppercase">Sesión Activa Verificada</div>
                  <div class="font-bold text-sm">${me.name || me.username} (${me.role})</div>
                </div>
                <div class="flex items-center gap-2">
                  <a href="${getAdminUrl()}" class="px-3 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 font-bold hover:bg-cyan-500/30 transition-colors">
                    Ir al Panel
                  </a>
                  <button id="btnLogoutActive" type="button" class="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-400 font-bold hover:bg-red-500/30 transition-colors">
                    Salir
                  </button>
                </div>
              </div>
            </div>
          `;
          document.getElementById('btnLogoutActive')?.addEventListener('click', () => {
            window.AuthService.logout();
            sessionStatusBox.style.display = 'none';
            window.Toast?.info('Has cerrado sesión exitosamente.');
          });
        }
      } else {
        window.AuthService.logout();
      }
    } catch {
      // Silencioso si el backend no responde todavía
    }
  }

  // Submit Paso 1: Verificar Llave Gerencial
  gateForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = (managerKeyInput?.value || '').trim();
    if (!key) {
      window.Toast?.warning('Ingresa la llave de acceso gerencial.');
      return;
    }
    showAlert('');
    btnGateSubmit.disabled = true;
    btnGateSubmit.innerHTML = `
      <span class="material-symbols-outlined animate-spin text-[20px]">progress_activity</span>
      <span>Verificando llave...</span>
    `;
    try {
      const res = await fetch(`${getApiBase()}/auth/manager-gate/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          access_key: key,
          remember: Boolean(rememberDeviceCheck?.checked),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.message || 'Llave gerencial inválida.';
        showAlert(msg, 'error');
        window.Toast?.error(msg, res.status === 429 ? 'Bloqueo Temporal' : 'Acceso Denegado');
        return;
      }
      setStoredDeviceToken(data.device_token, Boolean(rememberDeviceCheck?.checked));
      managerKeyInput.value = '';
      window.Toast?.success('Dispositivo autorizado correctamente.', 'Puerta Desbloqueada');
      showLoginStage(Boolean(data.gate_required), data.expires_at);
    } catch (err) {
      showAlert('No se pudo conectar con el servidor de autenticación.', 'error');
    } finally {
      btnGateSubmit.disabled = false;
      btnGateSubmit.innerHTML = `
        <span class="material-symbols-outlined text-[20px]">shield_lock</span>
        <span>Autorizar Dispositivo</span>
      `;
    }
  });

  // Submit Paso 2: Login JWT con Usuario y Contraseña
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const identifier = (emailInput?.value || '').trim();
    const password = passwordInput?.value || '';

    if (!identifier || !password) {
      window.Toast?.warning('Por favor completa usuario y contraseña.');
      return;
    }

    showAlert('');
    submitBtn.disabled = true;
    submitBtn.innerHTML = `
      <span class="material-symbols-outlined animate-spin text-[20px]">progress_activity</span>
      <span>Validando credenciales...</span>
    `;

    try {
      const result = await window.AuthService.login(identifier, password);
      const displayName = result.user?.name || result.user?.username || 'Administrador';
      window.Toast?.success(`¡Bienvenido ${displayName}!`, 'Acceso Autorizado');
      setTimeout(() => {
        window.location.href = getAdminUrl();
      }, 450);
    } catch (error) {
      const msg = error?.message || 'Credenciales inválidas.';
      if (error?.data?.code === 'manager_gate_required') {
        clearStoredDeviceToken();
        showAlert(msg, 'error');
        showGateStage();
      } else {
        showAlert(msg, 'error');
      }
      window.Toast?.error(msg, error?.status === 429 ? 'Bloqueo Temporal' : 'Acceso Denegado');
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = `
        <span class="material-symbols-outlined text-[20px]">login</span>
        <span>Ingresar al Panel Administrativo</span>
      `;
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPortal);
} else {
  initPortal();
}
