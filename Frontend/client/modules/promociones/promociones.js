/**
 * promociones.js - Promotions controller connecting view with promociones.api.js
 * Conexión exclusiva a los endpoints del Backend Django REST Framework.
 */

document.addEventListener('DOMContentLoaded', async () => {
  if (window.Navbar) window.Navbar.mount('#navbar-mount', 'promociones');
  if (window.Footer) window.Footer.mount('#footer-mount', 'promociones');

  const promosContainer = document.getElementById('promotionsGrid');

  async function loadPromotions() {
    if (promosContainer) {
      promosContainer.innerHTML = `
        <div class="col-span-full flex flex-col items-center justify-center py-16">
          <div class="w-10 h-10 border-4 border-electric-blue border-t-transparent rounded-full animate-spin mb-4"></div>
          <p class="text-sm font-semibold text-gray-500">Cargando promociones y combos de bodega...</p>
        </div>
      `;
    }
    try {
      const promos = await window.PromocionesApi.getPromociones();
      renderPromotions(promos);
    } catch (error) {
      console.error('[promociones.js] Error cargando promociones del backend:', error);
      if (promosContainer) {
        promosContainer.innerHTML = `
          <div class="col-span-full text-center py-12 text-gray-500">
            No fue posible cargar las promociones en este momento.
          </div>
        `;
      }
    }
  }

  function renderPromotions(promos) {
    if (!promosContainer) return;

    if (!promos || promos.length === 0) {
      promosContainer.innerHTML = `
        <div class="col-span-full text-center py-12 text-gray-500">
          No hay promociones activas en este momento.
        </div>
      `;
      return;
    }

    promosContainer.innerHTML = promos.map(promo => {
      const phone = window.CONFIG?.whatsappNumber || '584247544521';
      const waMsg = window.CONFIG?.whatsappTemplates?.comboQuote
        ? window.CONFIG.whatsappTemplates.comboQuote(promo.title, promo.sku, '')
        : `¡Hola El Vecino! Me interesa apartar la promo: ${promo.title}`;
      const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(waMsg)}`;
      const detailUrl = `./promociones-detalle.html?id=${encodeURIComponent(promo.id)}`;

      return `
        <div class="promo-card">
          <a href="${detailUrl}" class="relative w-full aspect-video bg-slate-surface overflow-hidden flex items-center justify-center p-4" title="Ver detalle de ${promo.title}">
            <span class="absolute top-3 left-3 bg-neon-magenta text-white font-['Outfit'] font-bold text-xs px-3 py-1 rounded-full uppercase tracking-wider shadow">
              ${promo.badge || 'PROMO EXCLUSIVA'}
            </span>
            ${promo.image ? `
              <img class="w-full h-full object-contain" src="${promo.image}" alt="${promo.title}" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
              <div class="no-img-placeholder" style="display: none; height: 100%; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);"><span class="material-symbols-outlined" style="font-size: 48px; color: #ff007f; opacity: 0.6;">${promo.icon || 'local_offer'}</span><span style="font-size: 11px; margin-top: 4px;">Sin Imagen</span></div>
            ` : `
              <div class="no-img-placeholder" style="display: flex; height: 100%; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);"><span class="material-symbols-outlined" style="font-size: 48px; color: #ff007f; opacity: 0.6;">${promo.icon || 'local_offer'}</span><span style="font-size: 11px; margin-top: 4px;">Sin Imagen</span></div>
            `}
          </a>

          <div class="p-6 flex flex-col justify-between flex-1 gap-4">
            <div>
              <div class="flex items-center justify-between text-xs text-gray-500 mb-1">
                <span class="font-bold text-electric-blue uppercase">${promo.category || 'COMBO'}</span>
                <span class="font-semibold text-emerald-600">${promo.stockNote || 'STOCK ACTIVO'}</span>
              </div>
              <h3 class="font-['Outfit'] font-bold text-lg text-deep-obsidian leading-snug">
                ${promo.title}
              </h3>
              <p class="text-xs text-gray-600 mt-2 line-clamp-2">
                ${promo.description}
              </p>
            </div>

            <div>
              <a
                href="${waUrl}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-card-quote w-full justify-center h-12 text-sm shadow-md"
              >
                <span class="material-symbols-outlined text-[20px]">chat</span>
                <span>Apartar Promo vía WhatsApp</span>
              </a>
              <a href="${detailUrl}" class="promo-back-btn w-full justify-center h-12 text-sm" style="display:flex;margin-top:.65rem">
                <span class="material-symbols-outlined text-[20px]">visibility</span>
                <span>Ver detalle completo</span>
              </a>
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  loadPromotions();
});
