/**
 * footer.js - Componente Modular Reutilizable del Footer para Comercializadora EL VECINO
 * Genera el pie de página oficial con enlaces de navegación, copyright y diseño Dark Neo-Tech.
 */

const Footer = {
  /**
   * Determina de forma dinámica la ruta relativa a la raíz del Frontend
   * @returns {string} Prefijo relativo, por ejemplo: './', '../../../'
   */
  getRootPrefix() {
    // 1. Detección precisa analizando el tag <script> que incluyó footer.js
    const script = document.querySelector('script[src*="components/footer/footer.js"]') ||
      document.querySelector('script[src*="footer.js"]');
    if (script && typeof script.getAttribute === 'function') {
      const srcAttr = script.getAttribute('src') || '';
      const idx = srcAttr.indexOf('components/footer/footer.js');
      if (idx !== -1) {
        return srcAttr.substring(0, idx);
      }
    }

    // 2. Fallback analizando la estructura de carpetas en window.location.pathname
    const path = (window.location.pathname || '').replace(/\\/g, '/');
    if (path.includes('/client/modules/')) {
      return '../../../';
    } else if (path.includes('/admin/modules/')) {
      return '../../';
    } else if (path.includes('/admin/') || path.includes('/client/')) {
      return '../';
    }
    return './';
  },

  /**
   * Detecta automáticamente la ruta activa analizando la URL actual o la sugerencia provista
   * @param {string} [suggestedPath] - Ruta sugerida: 'inicio' | 'promociones' | 'catalogo' | 'categorias' | 'destacados' | 'tiktok' | 'contacto'
   * @returns {string} Ruta activa resuelta
   */
  determineActivePath(suggestedPath) {
    // 1. Si se provee una ruta explícita válida (distinta a 'auto'), respetarla de forma prioritaria
    if (suggestedPath && suggestedPath !== 'auto') {
      return suggestedPath;
    }

    let path = '';
    let href = '';
    try {
      path = decodeURIComponent(window.location.pathname || '').toLowerCase().replace(/\\/g, '/');
      href = decodeURIComponent(window.location.href || '').toLowerCase();
    } catch (e) {
      path = (window.location.pathname || '').toLowerCase().replace(/\\/g, '/');
      href = (window.location.href || '').toLowerCase();
    }

    // 2. Auto-detección mediante análisis de la URL/archivo actual
    if (path.includes('categoria') || href.includes('categoria')) {
      return 'categorias';
    }
    if (path.includes('promocion') || href.includes('promocion')) {
      return 'promociones';
    }
    if (path.includes('catalogo') || path.includes('/product/') || path.includes('product.html') || path.includes('detail.html') || href.includes('catalogo')) {
      return 'catalogo';
    }
    if (path.includes('destacado') || href.includes('destacado')) {
      return 'destacados';
    }
    if (path.includes('tiktok') || path.includes('video') || href.includes('tiktok')) {
      return 'tiktok';
    }
    if (path.includes('contacto') || href.includes('contacto')) {
      return 'contacto';
    }

    // 3. Fallback a portada principal
    return 'inicio';
  },

  /**
   * Monta el footer en el selector objetivo o lo agrega al final del body
   * @param {string} selector - Selector del contenedor objetivo (default: '#footer-mount')
   * @param {string} [activePath] - Ruta activa: 'inicio' | 'promociones' | 'catalogo' | 'categorias' | 'destacados' | 'tiktok' | 'contacto' | 'auto'
   */
  mount(selector = '#footer-mount', activePath = 'auto') {
    const resolvedPath = this.determineActivePath(activePath);
    this.activePath = resolvedPath;

    let target = document.querySelector(selector);
    if (!target) {
      target = document.createElement('div');
      target.id = 'footer-mount';
      document.body.appendChild(target);
    }

    const rootPrefix = this.getRootPrefix();
    const catalogUrl = `${rootPrefix}client/modules/product/product.html`;
    const tiktokUrl = `${rootPrefix}client/modules/tiktok/tiktok.html`;
    const currentYear = new Date().getFullYear();
    const logoUrl = `${rootPrefix}assets/images/logo.jpg`;

    const footerHtml = `
      <footer class="footer">
        <div class="footer-inner">
          <div class="footer-top">
            <div class="footer-brand">
              <div class="footer-logo-badge">
                <img src="${logoUrl}" alt="EL VECINO — Electro &amp; Hogar" loading="eager">
              </div>
              <span class="footer-brand-title">EL VECINO</span>
            </div>

            <div class="footer-nav-links">
              <a href="${rootPrefix}index.html" class="${resolvedPath === 'inicio' ? 'text-neon-cyan active' : ''}">Inicio</a>
              <a href="${rootPrefix}promociones.html" class="${resolvedPath === 'promociones' ? 'text-neon-cyan active' : ''}">Promociones y Combos</a>
              <a href="${catalogUrl}" class="${resolvedPath === 'catalogo' ? 'text-neon-cyan active' : ''}">Catálogo</a>
              <a href="${rootPrefix}categorias.html" class="${resolvedPath === 'categorias' ? 'text-neon-cyan active' : ''}">Categorías</a>
              <a href="${tiktokUrl}" class="${resolvedPath === 'tiktok' ? 'text-neon-cyan active' : ''}">Vídeo Catálogo</a>
            </div>
          </div>

          <div class="footer-bottom">
            <p>© ${currentYear} EL VECINO. Catálogo Técnico y Comercial sin precios fijos online.</p>
            <div class="footer-contact-group">
              <div class="footer-social-links" aria-label="Redes sociales">
                <a href="https://www.instagram.com/elvecinocom?stkn=ZDNlZDc0MzIxNw==" target="_blank" rel="noopener noreferrer" class="footer-social-btn footer-social-ig" title="Instagram @elvecinocom" aria-label="Instagram">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                  </svg>
                </a>
                <a href="https://wa.me/584247544521" target="_blank" rel="noopener noreferrer" class="footer-social-btn footer-social-wa" title="WhatsApp +58 424-7544521" aria-label="WhatsApp">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                  </svg>
                </a>
                <a href="https://www.tiktok.com/@elvecinocom011?is_from_webapp=1&sender_device=pc" target="_blank" rel="noopener noreferrer" class="footer-social-btn footer-social-tk" title="TikTok @elvecinocom011" aria-label="TikTok">
                  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                    <path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
                  </svg>
                </a>
              </div>
              <p>Contacto: <a href="https://wa.me/584247544521" target="_blank" rel="noopener noreferrer" class="footer-contact-link">+58 424-7544521</a></p>
            </div>
          </div>
        </div>
      </footer>
    `;

    if (target.tagName && target.tagName.toLowerCase() === 'footer') {
      target.outerHTML = footerHtml;
    } else {
      target.innerHTML = footerHtml;
    }

    this.initFloatingDockObserver();
    this.bindPrivatePortalShortcut(rootPrefix);
  },

  /**
   * Oculta suavemente el botón flotante de WhatsApp (#floatingDock) cuando el footer
   * entra en pantalla y lo vuelve a mostrar al subir (aplica en todas las pestañas).
   */
  initFloatingDockObserver() {
    if (this._dockObserver) {
      this._dockObserver.disconnect();
      this._dockObserver = null;
    }

    const footerEl = document.querySelector('#footer-mount .footer') || document.querySelector('footer.footer') || document.querySelector('footer');
    if (!footerEl) return;

    const setHidden = (hide) => {
      const dock = document.getElementById('floatingDock');
      if (dock) {
        dock.classList.toggle('is-hidden', hide);
      }
    };

    if ('IntersectionObserver' in window) {
      this._dockObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => setHidden(entry.isIntersecting));
        },
        { root: null, threshold: 0.05 }
      );
      this._dockObserver.observe(footerEl);
    } else {
      if (this._dockScrollHandler) {
        window.removeEventListener('scroll', this._dockScrollHandler);
      }
      this._dockScrollHandler = () => {
        const rect = footerEl.getBoundingClientRect();
        setHidden(rect.top < window.innerHeight && rect.bottom > 0);
      };
      window.addEventListener('scroll', this._dockScrollHandler, { passive: true });
      this._dockScrollHandler();
    }
  },

  /**
   * Gesto secreto discreto para Gerencia (sin botones ni pistas visuales para clientes):
   * - 5 clics/toques rápidos sobre el logo del footer (< 3 segundos)
   * - Atajo de teclado Ctrl + Shift + L (en PC)
   */
  bindPrivatePortalShortcut(rootPrefix) {
    const portalUrl = `${rootPrefix}acceso-gerencia-ev26/`;

    const brandEl = document.querySelector('.footer-brand');
    if (brandEl && !brandEl.dataset.evGateBound) {
      brandEl.dataset.evGateBound = '1';
      let tapCount = 0;
      let tapTimer = null;
      brandEl.addEventListener('click', () => {
        tapCount += 1;
        clearTimeout(tapTimer);
        if (tapCount >= 5) {
          tapCount = 0;
          window.location.href = portalUrl;
          return;
        }
        tapTimer = setTimeout(() => { tapCount = 0; }, 2800);
      });
    }

    if (!window.__evPortalKeyBound) {
      window.__evPortalKeyBound = true;
      document.addEventListener('keydown', (e) => {
        const tag = (e.target?.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || e.target?.isContentEditable) return;
        if (e.ctrlKey && e.shiftKey && (e.key === 'L' || e.key === 'l')) {
          e.preventDefault();
          window.location.href = portalUrl;
        }
      });
    }
  }
};

if (typeof window !== 'undefined') {
  window.Footer = Footer;
}
