/**
 * promociones.js - Publicaciones de Ofertas, Combos & Productos con Rebaja
 * Formato Matriz / Grid (Filas y Columnas) con conexión exclusiva al Backend Django.
 */

let allPromotionsData = [];
let currentFilter = 'all'; // 'all' | 'combos' | 'discounts'

function safeOfferText(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const clean = value.trim();
  if (!clean || ['undefined', 'null', 'nan'].includes(clean.toLowerCase())) return fallback;
  return clean;
}

document.addEventListener("DOMContentLoaded", () => {
  initPromocionesPage();
});

async function initPromocionesPage() {
  // Inicializar componentes globales
  if (window.Navbar && document.getElementById("navbar-mount")) {
    window.Navbar.mount("#navbar-mount", "promociones");
  }
  if (window.Footer && document.getElementById("footer-mount")) {
    window.Footer.mount("#footer-mount", "promociones");
  }

  renderBenefits();
  setupWhatsAppFloatingBtn();
  setupModalDismiss();

  // Cargar ofertas unificadas desde el backend Django
  await loadPromotions();
}

/**
 * Genera el enlace oficial a WhatsApp con mensaje codificado
 */
function getWhatsAppLink(message) {
  const phone = window.CONFIG?.whatsappNumber || '584247544521';
  const encodedMsg = encodeURIComponent(message || window.CONFIG?.whatsappTemplates?.generalQuote || '¡Hola El Vecino!');
  return `https://wa.me/${phone}?text=${encodedMsg}`;
}

/**
 * Renderiza la barra de beneficios de bodega
 */
function renderBenefits() {
  const container = document.getElementById("benefitsContainer");
  if (!container || !window.CONFIG?.benefits) return;

  container.innerHTML = window.CONFIG.benefits.map(b => `
    <div class="benefit-card">
      <span class="material-symbols-outlined benefit-icon">${b.icon}</span>
      <div class="flex flex-col">
        <span class="benefit-title">${b.title}</span>
        <span class="benefit-subtitle">${b.subtitle}</span>
      </div>
    </div>
  `).join("");
}

/**
 * Skeletons de carga en formato grid
 */
function renderLoadingSkeletons(container) {
  container.className = "combos-container layout-grid";
  container.innerHTML = Array.from({ length: 6 }).map(() => `
    <article class="combo-card combo-card-duo skeleton-card" style="opacity: 0.6; pointer-events: none; min-height: 380px;">
      <div class="combo-duo-img-box" style="background: linear-gradient(90deg, #1e293b 25%, #334155 50%, #1e293b 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite; height: 160px;"></div>
      <div class="combo-duo-body" style="padding: 14px 12px; display: flex; flex-direction: column; gap: 8px;">
        <div style="height: 20px; width: 75%; background: #334155; border-radius: 4px;"></div>
        <div style="height: 14px; width: 50%; background: #1e293b; border-radius: 4px; margin-bottom: 6px;"></div>
        <div style="height: 48px; width: 100%; background: #1e293b; border-radius: 6px;"></div>
        <div style="height: 38px; width: 100%; background: #334155; border-radius: 8px; margin-top: auto;"></div>
      </div>
    </article>
  `).join("");
}

/**
 * Carga las ofertas del backend (tanto combos como productos con rebaja)
 */
async function loadPromotions() {
  const container = document.getElementById("combosContainer");
  if (!container) return;

  renderLoadingSkeletons(container);

  try {
    let promos = [];
    if (window.ProductApi && typeof window.ProductApi.getAllPromotions === 'function') {
      promos = await window.ProductApi.getAllPromotions();
    } else if (window.ProductApi && typeof window.ProductApi.getCombos === 'function') {
      promos = await window.ProductApi.getCombos();
    }

    allPromotionsData = Array.isArray(promos) ? promos : [];

    // Actualizar contadores de las pestañas
    updateFilterTabCounters();

    // Renderizar la cuadrícula filtrada
    renderPromotionsGrid();

    // Notificar a Navbar para refrescar reactivamente si hiciera falta
    window.dispatchEvent(new CustomEvent('promotions:updated'));

  } catch (error) {
    console.error('[promociones.js] Error al cargar promociones del backend:', error);
    container.className = "combos-container";
    container.innerHTML = `
      <div class="empty-state" style="text-align: center; padding: var(--space-3xl) var(--space-md); grid-column: 1 / -1;">
        <span class="material-symbols-outlined empty-state-icon" style="font-size: 64px; color: #ef4444; margin-bottom: var(--space-md);">cloud_off</span>
        <h3 class="empty-state-title" style="font-size: var(--font-size-2xl); font-weight: 800; margin-bottom: var(--space-sm);">Error al conectar con bodega</h3>
        <p class="empty-state-text text-muted" style="max-width: 480px; margin: 0 auto var(--space-lg);">
          No pudimos consultar las promociones y rebajas del servidor (${error.message || 'Error de red'}).
        </p>
        <button onclick="loadPromotions()" class="btn btn-neon-cyan">
          <span class="material-symbols-outlined">refresh</span>
          <span>Reintentar</span>
        </button>
      </div>
    `;
  }
}

function isComboOffer(p) {
  if (!p || typeof p !== 'object') return false;
  if (p.isCombo === true || p.type === 'combo') return true;
  if (p.isCombo === false || p.type === 'discount') return false;
  return Array.isArray(p.combo_products) || Array.isArray(p.items);
}

/**
 * Actualiza los badges de conteo en las pestañas de filtro
 */
function updateFilterTabCounters() {
  const totalAll = allPromotionsData.length;
  const totalCombos = allPromotionsData.filter(isComboOffer).length;
  const totalDiscounts = allPromotionsData.filter(p => !isComboOffer(p)).length;

  const countAllEl = document.getElementById("tabCountAll");
  const countCombosEl = document.getElementById("tabCountCombos");
  const countDiscountsEl = document.getElementById("tabCountDiscounts");

  if (countAllEl) countAllEl.textContent = totalAll;
  if (countCombosEl) countCombosEl.textContent = totalCombos;
  if (countDiscountsEl) countDiscountsEl.textContent = totalDiscounts;
}

/**
 * Filtra las ofertas en la matriz según la categoría seleccionada
 */
window.filterPromotions = function(filter, btnElement) {
  currentFilter = filter;
  document.querySelectorAll("#promotionsFilterTabs .filter-tab-btn").forEach(btn => {
    btn.classList.remove("active");
  });
  if (btnElement) {
    btnElement.classList.add("active");
  }
  renderPromotionsGrid();
};

/**
 * Renderiza la matriz / grid de promociones (en filas y columnas)
 */
function renderPromotionsGrid() {
  const container = document.getElementById("combosContainer");
  if (!container) return;

  container.className = "combos-container layout-grid";

  let filtered = allPromotionsData;
  if (currentFilter === 'combos') {
    filtered = allPromotionsData.filter(isComboOffer);
  } else if (currentFilter === 'discounts') {
    filtered = allPromotionsData.filter(p => !isComboOffer(p));
  }

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="text-align: center; padding: var(--space-3xl) var(--space-md); grid-column: 1 / -1;">
        <span class="material-symbols-outlined empty-state-icon" style="font-size: 64px; color: var(--neon-magenta); margin-bottom: var(--space-md);">local_fire_department</span>
        <h3 class="empty-state-title" style="font-size: var(--font-size-2xl); font-weight: 800; margin-bottom: var(--space-sm);">No hay publicaciones en esta categoría</h3>
        <p class="empty-state-text text-muted" style="max-width: 480px; margin: 0 auto var(--space-lg);">
          Actualmente no disponemos de ofertas vigentes bajo este filtro. Consulta las demás pestañas o vuelve al catálogo principal.
        </p>
        <button onclick="filterPromotions('all', document.querySelector('[data-filter=all]'))" class="btn btn-neon-cyan">
          <span class="material-symbols-outlined">restart_alt</span>
          <span>Ver Todas las Ofertas</span>
        </button>
      </div>
    `;
    return;
  }

  // Renderizar todas las cartas en formato matriz / grid
  container.innerHTML = filtered.map(promo => createPromotionCardHTML(promo)).join("");
}

/**
 * Genera el HTML de la tarjeta siguiendo el formato exacto del index (combo-card-duo)
 * Con soporte completo tanto para combos (grupo de productos) como para productos individuales con rebaja
 */
function createPromotionCardHTML(promo) {
  const isCombo = isComboOffer(promo);
  promo.title = safeOfferText(promo.title, safeOfferText(promo.name, isCombo ? 'Combo Promocional' : 'Promoción Especial'));
  promo.description = safeOfferText(promo.description, safeOfferText(promo.tagline));
  promo.badge = safeOfferText(promo.badge, isCombo ? 'COMBO ESTRELLA' : 'REBAJA FLASH');
  promo.productName = safeOfferText(promo.productName, safeOfferText(promo.product?.name, safeOfferText(promo.name, 'Producto en promoción')));
  promo.image = safeOfferText(promo.image, safeOfferText(promo.image_url, safeOfferText(promo.product?.image)));
  const items = Array.isArray(promo.items) ? promo.items.slice(0, 3) : [];
  const includedItemsText = items.map(i => safeOfferText(i.name, 'Producto incluido')).join(", ");

  let waMsg = '';
  if (isCombo) {
    waMsg = window.CONFIG?.whatsappTemplates?.comboQuote
      ? window.CONFIG.whatsappTemplates.comboQuote(promo.title, promo.sku, includedItemsText)
      : `¡Hola El Vecino! Me interesa cotizar el combo: ${promo.title} (SKU: ${promo.sku || promo.id})`;
  } else {
    waMsg = `¡Hola El Vecino! Me interesa solicitar cotización con descuento para: ${promo.productName || promo.title} (SKU: ${promo.sku || promo.id}, Beneficio: ${promo.badge}).`;
  }
  const waLink = getWhatsAppLink(waMsg);

  const iconName = isCombo ? 'auto_awesome' : 'percent';
  const badgeClass = promo.badgeColor || (isCombo ? 'neon-magenta' : 'neon-cyan');

  return `
    <article class="combo-card combo-card-duo" data-promo-id="${promo.id}" data-type="${promo.type}">
      <div class="combo-duo-img-box" onclick="window.location.href='./client/modules/promociones/promociones-detalle.html?id=${encodeURIComponent(promo.id)}'" style="cursor: pointer; display: flex; align-items: center; justify-content: center; background: #FFFFFF; height: 130px; position: relative;" title="Ver detalles de la oferta">
        ${promo.image ? `
          <img class="combo-duo-img" src="${promo.image}" alt="${promo.title}" loading="lazy" style="object-fit: contain; background: #FFFFFF; padding: 6px;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
          <div class="no-img-placeholder" style="display: none; height: 180px; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size: 52px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${promo.icon || iconName}</span>
            <span style="font-size: 11px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen</span>
          </div>
        ` : `
          <div class="no-img-placeholder" style="display: flex; height: 180px; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size: 52px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${promo.icon || iconName}</span>
            <span style="font-size: 11px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen</span>
          </div>
        `}
        <div class="combo-duo-badges">
          <span class="badge badge-${badgeClass}">
            <span class="material-symbols-outlined">${iconName}</span>
            <span>${promo.badge || (isCombo ? 'COMBO ESTRELLA' : 'REBAJA FLASH')}</span>
          </span>
        </div>
      </div>

      <div class="combo-duo-body">
        <h3 class="combo-duo-title" onclick="window.location.href='./client/modules/promociones/promociones-detalle.html?id=${encodeURIComponent(promo.id)}'" style="cursor: pointer;" title="${promo.title}">${promo.title}</h3>
        <p class="combo-duo-tagline">${promo.description || promo.tagline || ''}</p>

        <!-- Bloque condicional: Combo vs. Producto con Rebaja -->
        ${isCombo ? `
          <span class="combo-duo-inclusions-label">Equipos Incluidos en el Combo:</span>
          <div class="combo-duo-inclusions">
            ${items.map(item => `
              <div class="combo-duo-inclusion-item">
                <div class="combo-duo-thumb-wrap" style="width: 38px; height: 38px; border-radius: 4px; overflow: hidden; margin-right: 8px; flex-shrink: 0; background: #0f172a; display: flex; align-items: center; justify-content: center;">
                  ${(item.image || promo.image) ? `
                    <img src="${item.image || promo.image}" alt="${safeOfferText(item.name, 'Producto incluido')}" style="width: 100%; height: 100%; object-fit: contain; background: #FFFFFF; padding: 3px;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
                    <span class="material-symbols-outlined" style="display: none; font-size: 20px; color: #00f0ff; opacity: 0.6;">${item.icon || 'devices'}</span>
                  ` : `
                    <span class="material-symbols-outlined" style="font-size: 20px; color: #00f0ff; opacity: 0.6;">${item.icon || 'devices'}</span>
                  `}
                </div>
                <div class="combo-duo-inclusion-info">
                  <span class="combo-duo-inclusion-name" title="${safeOfferText(item.name, 'Producto incluido')}">${safeOfferText(item.name, 'Producto incluido')}</span>
                  ${item.quantity && item.quantity > 1 ? `<span class="combo-duo-inclusion-detail">Cantidad: ${item.quantity}</span>` : ''}
                </div>
              </div>
            `).join("")}
          </div>
        ` : `
          <span class="combo-duo-inclusions-label" style="color: var(--neon-cyan);">Beneficio de la Oferta:</span>
          <div class="combo-duo-inclusions">
            <div class="combo-duo-inclusion-item" style="border-left-color: var(--neon-cyan);">
              <div class="combo-duo-thumb-wrap" style="width: 38px; height: 38px; border-radius: 4px; overflow: hidden; margin-right: 8px; flex-shrink: 0; background: #0f172a; display: flex; align-items: center; justify-content: center;">
                ${promo.image ? `
                  <img src="${promo.image}" alt="${promo.title}" style="width: 100%; height: 100%; object-fit: contain; background: #FFFFFF; padding: 3px;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
                  <span class="material-symbols-outlined" style="display: none; font-size: 20px; color: #00f0ff; opacity: 0.6;">${promo.icon || 'local_offer'}</span>
                ` : `
                  <span class="material-symbols-outlined" style="font-size: 20px; color: #00f0ff; opacity: 0.6;">${promo.icon || 'local_offer'}</span>
                `}
              </div>
              <div class="combo-duo-inclusion-info">
                <span class="combo-duo-inclusion-name" title="${promo.productName || promo.title}">${promo.productName || promo.title}</span>
                <span class="combo-duo-inclusion-detail">Garantía oficial directa y flete bonificado</span>
              </div>
            </div>

            <div style="background: rgba(0, 240, 255, 0.05); border: 1px solid rgba(0, 240, 255, 0.2); border-radius: var(--radius-sm); padding: 8px 10px; display: flex; align-items: center; justify-content: space-between; margin-top: 4px;">
              <div class="flex items-center gap-xs">
                <span class="material-symbols-outlined text-neon-cyan" style="font-size: 16px;">local_offer</span>
                <span style="font-size: 0.72rem; color: var(--pure-white); font-weight: 700;">Descuento Especial:</span>
              </div>
              <span class="badge badge-neon-cyan" style="font-size: 0.7rem; font-weight: 800;">${promo.badge}</span>
            </div>
          </div>
        `}

        <div class="combo-duo-footer" style="margin-top: auto; padding-top: 8px; display: flex; gap: 6px;">
          <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn btn-neon-cyan btn-combo-quote flex-1 justify-center">
            <span class="material-symbols-outlined">chat</span>
            <span>${isCombo ? 'Cotizar Combo' : 'Cotizar Rebaja'}</span>
          </a>
          <button onclick="window.location.href='./client/modules/promociones/promociones-detalle.html?id=${encodeURIComponent(promo.id)}'" class="btn btn-outline" style="color: var(--pure-white); border-color: rgba(255,255,255,0.2); padding: 0 12px;" title="Ver ficha completa">
            <span class="material-symbols-outlined">visibility</span>
          </button>
        </div>
      </div>
    </article>
  `;
}

/**
 * Modal detallado unificado para Combos y Productos con Rebaja
 */
window.openPromoModal = function(promoId) {
  const promo = allPromotionsData.find(p => String(p.id) === String(promoId));
  if (!promo) return;

  const modal = document.getElementById("productModal");
  const modalContent = document.getElementById("modalContent");
  if (!modal || !modalContent) return;

  const isCombo = Boolean(promo.isCombo || promo.type === 'combo');
  const iconName = isCombo ? 'auto_awesome' : 'percent';
  const items = Array.isArray(promo.items) ? promo.items : [];
  promo.title = safeOfferText(promo.title, safeOfferText(promo.name, isCombo ? 'Combo Promocional' : 'Promoción Especial'));
  promo.description = safeOfferText(promo.description, safeOfferText(promo.tagline));
  promo.badge = safeOfferText(promo.badge, isCombo ? 'COMBO MAYORISTA' : 'REBAJA FLASH');
  promo.productName = safeOfferText(promo.productName, safeOfferText(promo.product?.name, safeOfferText(promo.name, 'Producto en promoción')));
  promo.image = safeOfferText(promo.image, safeOfferText(promo.image_url, safeOfferText(promo.product?.image)));
  const includedItemsText = items.map(i => safeOfferText(i.name, 'Producto incluido')).join(", ");

  let waMsg = '';
  if (isCombo) {
    waMsg = window.CONFIG?.whatsappTemplates?.comboQuote
      ? window.CONFIG.whatsappTemplates.comboQuote(promo.title, promo.sku, includedItemsText)
      : `¡Hola El Vecino! Me interesa cotizar el combo completo: ${promo.title}`;
  } else {
    waMsg = `¡Hola El Vecino! Me interesa solicitar cotización con descuento para: ${promo.productName || promo.title} (SKU: ${promo.sku || promo.id}, Descuento: ${promo.badge}).`;
  }
  const waLink = getWhatsAppLink(waMsg);

  modalContent.innerHTML = `
    <div class="modal-content-grid">
      <div class="flex flex-col gap-sm">
        <div class="modal-img-box" style="background: var(--deep-obsidian); border-radius: var(--radius-xl); overflow: hidden; display: flex; align-items: center; justify-content: center; min-height: 220px;">
          ${promo.image ? `
            <img class="modal-img" src="${promo.image}" alt="${promo.title}" style="max-height: 320px; object-fit: contain; width: 100%;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
            <div class="no-img-placeholder" style="display: none; height: 220px; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
              <span class="material-symbols-outlined" style="font-size: 64px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${promo.icon || iconName}</span>
              <span style="font-size: 12px; margin-top: 8px; letter-spacing: 0.05em;">Sin Imagen Registrada</span>
            </div>
          ` : `
            <div class="no-img-placeholder" style="display: flex; height: 220px; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
              <span class="material-symbols-outlined" style="font-size: 64px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${promo.icon || iconName}</span>
              <span style="font-size: 12px; margin-top: 8px; letter-spacing: 0.05em;">Sin Imagen Registrada</span>
            </div>
          `}
        </div>
        <div>
          <div class="flex items-center gap-xs">
            <span class="badge badge-${promo.badgeColor || (isCombo ? 'neon-magenta' : 'neon-cyan')}">${promo.badge || (isCombo ? 'COMBO MAYORISTA' : 'REBAJA FLASH')}</span>
            <span class="badge badge-dark">ID: ${promo.sku || promo.id}</span>
          </div>
          <h2 class="section-title" style="margin-top: var(--space-xs); font-size: var(--font-size-2xl);">${promo.title}</h2>
          <p class="section-subtitle" style="color: var(--text-muted); font-size: var(--font-size-sm);">${promo.description || promo.tagline || ''}</p>
        </div>
      </div>

      <div>
        <h4 class="font-display font-bold text-base" style="margin-bottom: var(--space-sm); border-bottom: 1px solid var(--slate-border); padding-bottom: var(--space-xs);">
          ${isCombo ? 'Equipos y Beneficios Incluidos en el Paquete' : 'Detalles de la Rebaja y Garantía Oficial'}
        </h4>

        ${isCombo ? `
          <div class="flex flex-col gap-sm" style="margin-bottom: var(--space-md); max-height: 240px; overflow-y: auto;">
            ${items.map(item => `
              <div class="combo-inclusion-item" style="background: var(--slate-surface); border: 1px solid var(--slate-border); border-radius: var(--radius-md); padding: 8px 12px; display: flex; align-items: center; gap: 12px;">
                <div class="combo-inclusion-thumb-wrap" style="width: 52px; height: 52px; flex-shrink: 0; border-radius: var(--radius-sm); overflow: hidden; background: #0f172a; display: flex; align-items: center; justify-content: center;">
                  ${(item.image || promo.image) ? `
                    <img class="combo-inclusion-thumb" src="${item.image || promo.image}" alt="${safeOfferText(item.name, 'Producto incluido')}" style="width: 100%; height: 100%; object-fit: contain; background: #FFFFFF; padding: 3px;" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
                    <span class="material-symbols-outlined" style="display: none; font-size: 24px; color: #00f0ff; opacity: 0.6;">${item.icon || 'devices'}</span>
                  ` : `
                    <span class="material-symbols-outlined" style="font-size: 24px; color: #00f0ff; opacity: 0.6;">${item.icon || 'devices'}</span>
                  `}
                </div>
                <div class="combo-inclusion-content" style="flex: 1;">
                  <span class="combo-inclusion-name" style="color: var(--deep-obsidian); font-weight: 600; font-size: var(--font-size-sm); display: block;">${safeOfferText(item.name, 'Producto incluido')}</span>
                  ${item.quantity && item.quantity > 1 ? `<span style="font-size: var(--font-size-xs); color: var(--electric-blue); font-weight: bold;">Unidades: ${item.quantity}</span>` : ''}
                </div>
              </div>
            `).join("")}
          </div>
        ` : `
          <div style="background: var(--slate-surface); border: 1px solid var(--slate-border); border-radius: var(--radius-lg); padding: var(--space-md); margin-bottom: var(--space-md);">
            <div class="flex items-center justify-between" style="margin-bottom: 8px;">
              <span style="font-size: var(--font-size-sm); color: var(--text-muted); font-weight: 600;">Producto en Promoción:</span>
              <span class="badge badge-neon-cyan" style="font-size: 0.7rem; font-weight: 800;">${promo.badge}</span>
            </div>
            <h3 style="font-size: var(--font-size-base); font-weight: 800; color: var(--deep-obsidian); margin-bottom: 8px;">${promo.productName || promo.title}</h3>
            <div class="flex items-center gap-xs text-electric-blue font-bold" style="font-size: var(--font-size-sm);">
              <span class="material-symbols-outlined text-[18px]">verified</span>
              <span>Descuento preferencial de bodega aplicable directamente en tu cotización</span>
            </div>
          </div>
        `}

        <div class="modal-warehouse-notice" style="background: rgba(0, 240, 255, 0.05); border: 1px solid rgba(0, 240, 255, 0.2); border-radius: var(--radius-lg); padding: var(--space-sm); margin-bottom: var(--space-lg);">
          <div class="flex items-center gap-xs text-electric-blue font-bold">
            <span class="material-symbols-outlined">inventory</span>
            <span>Publicación Oficial Directa de Bodega</span>
          </div>
          <p class="text-muted" style="font-size: var(--font-size-xs); margin-top: var(--space-3xs); line-height: 1.4;">
            Lote sellado con flete bonificado y garantía de fábrica directa. Consultamos disponibilidad en tiempo real al cotizar por WhatsApp.
          </p>
        </div>

        <div class="flex gap-sm">
          <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn btn-neon-cyan btn-full btn-lg">
            <span class="material-symbols-outlined">chat</span>
            <span>${isCombo ? 'Cotizar Paquete Completo por WhatsApp' : 'Solicitar Cotización de la Rebaja por WhatsApp'}</span>
          </a>
        </div>
      </div>
    </div>
  `;

  modal.classList.add("open");
};

window.closeProductModal = function() {
  const modal = document.getElementById("productModal");
  if (modal) {
    modal.classList.remove("open");
  }
};

function setupModalDismiss() {
  const modal = document.getElementById("productModal");
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        closeProductModal();
      }
    });
  }
}

/**
 * Configuración del botón flotante de WhatsApp
 */
function setupWhatsAppFloatingBtn() {
  const dock = document.getElementById("floatingDock");
  if (!dock) return;

  const phone = window.CONFIG?.whatsappNumber || '584247544521';
  const msg = window.CONFIG?.whatsappTemplates?.generalQuote || '¡Hola El Vecino! Deseo cotizar las promociones y combos de temporada.';
  const link = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;

  dock.innerHTML = `
    <a href="${link}" target="_blank" rel="noopener noreferrer" class="floating-whatsapp-btn" title="Cotizar por WhatsApp">
      <span class="material-symbols-outlined">chat</span>
      <span>Cotizar WhatsApp</span>
    </a>
  `;
}

window.loadPromotions = loadPromotions;
