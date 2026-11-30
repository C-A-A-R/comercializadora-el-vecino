/**
 * footer.js - Componente Modular Reutilizable del Footer para Comercializadora EL VECINO
 * Genera el pie de página oficial con enlaces de navegación, copyright y diseño Dark Neo-Tech.
 */

const Footer = {
  /**
   * Determina de forma dinámica la ruta relativa a la raíz del Frontend
   * @returns {string} Prefijo relativo ('./', '../', etc.)
   */
  getRootPrefix() {
    const script = document.querySelector('script[src*="components/footer/footer.js"]') ||
                   document.querySelector('script[src*="footer.js"]');
    if (script) {
      const srcAttr = script.getAttribute('src') || '';
      const idx = srcAttr.indexOf('components/footer/footer.js');
      if (idx !== -1) {
        return srcAttr.substring(0, idx);
      }
    }

    const path = window.location.pathname.replace(/\\/g, '/');
    if (path.includes('/client/modules/')) {
      return '../../../';
    } else if (path.includes('/admin/modules/')) {
      return '../../';
    } else if (path.includes('/admin/') || path.includes('/client/')) {
      return '../';
    }
    return './';
  },

  mount(targetSelector = '#footer-mount', activePath = 'inicio') {
    const target = document.querySelector(targetSelector);
    if (!target) return;

    const rootPrefix = this.getRootPrefix();
    const currentYear = new Date().getFullYear();

    const footerHtml = `
      <footer class="footer-main">
        <div class="container">
          <div class="footer-grid">
            <div class="footer-brand">
              <div class="footer-logo-badge">
                <span class="material-symbols-outlined text-neon-cyan">bolt</span>
              </div>
              <span class="footer-brand-title">EL VECINO</span>
            </div>

            <div class="footer-nav-links">
              <a href="${rootPrefix}index.html" class="${activePath === 'inicio' ? 'text-neon-cyan' : ''}">Inicio</a>
              <a href="${rootPrefix}promociones.html" class="${activePath === 'promociones' ? 'text-neon-cyan' : ''}">Promociones</a>
              <a href="${rootPrefix}client/modules/product/product.html" class="${activePath === 'catalogo' || activePath === 'productos' ? 'text-neon-cyan' : ''}">Catálogo</a>
              <a href="${rootPrefix}categorias.html" class="${activePath === 'categorias' ? 'text-neon-cyan' : ''}">Categorías</a>
              <a href="${rootPrefix}destacados.html" class="${activePath === 'destacados' ? 'text-neon-cyan' : ''}">Destacados</a>
              <a href="${rootPrefix}client/modules/tiktok/tiktok.html" class="${activePath === 'tiktok' ? 'text-neon-cyan' : ''}">Vídeo Catálogo</a>
              <a href="${rootPrefix}contacto.html" class="${activePath === 'contacto' ? 'text-neon-cyan' : ''}">Contacto</a>
            </div>
          </div>

          <div class="footer-bottom">
            <p>© ${currentYear} EL VECINO. Catálogo Técnico y Comercial sin precios fijos online.</p>
            <p>Sistema Electric Neo-Tech con Cotización Directa.</p>
          </div>
        </div>
      </footer>
    `;

    if (target.tagName && target.tagName.toLowerCase() === 'footer') {
      target.outerHTML = footerHtml;
    } else {
      target.innerHTML = footerHtml;
    }
  }
};

if (typeof window !== 'undefined') {
  window.Footer = Footer;
}
