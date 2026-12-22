/**
 * index.js — Lógica modular exclusiva para la página de Inicio (Index)
 * Comercializadora EL VECINO — Electric Neo-Tech
 * Conectado 100% al Backend Django (sin datos estáticos ni mocks).
 */

// ==========================================================================
// UTILIDADES COMUNES
// ==========================================================================

/**
 * Genera el enlace directo a WhatsApp con codificación segura
 */
function getWhatsAppLink(message) {
  const phone = (window.CONFIG && (window.CONFIG.whatsappNumber || window.CONFIG.WHATSAPP_PHONE)) || "573001234567";
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}
window.getWhatsAppLink = getWhatsAppLink;

// ==========================================================================
// COMPONENTES GLOBALES (NAVBAR & FOOTER)
// ==========================================================================
function initGlobalComponents() {
  if (window.Navbar && typeof window.Navbar.mount === 'function') {
    window.Navbar.mount('#navbar-mount', 'inicio');
  }

  if (window.Footer && typeof window.Footer.mount === 'function') {
    window.Footer.mount('#footer-mount', 'inicio');
  }
}

// ==========================================================================
// SECCIÓN 1: BARRA DE BENEFICIOS DE BODEGA
// ==========================================================================
function renderBenefits() {
  const container = document.getElementById("benefitsContainer");
  const benefits = window.CONFIG?.benefits || [];
  if (!container || !benefits.length) return;

  container.innerHTML = benefits.map(b => `
    <div class="benefit-card">
      <span class="material-symbols-outlined benefit-icon">${b.icon}</span>
      <div>
        <h4 class="benefit-title">${b.title}</h4>
        <p class="benefit-subtitle">${b.subtitle || ''}</p>
      </div>
    </div>
  `).join("");
}

// ==========================================================================
// SECCIÓN 2: PROMOCIONES Y COMBOS (BACKEND DJANGO)
// ==========================================================================
let backendCombosList = [];

function safeOfferText(value, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const clean = value.trim();
  if (!clean || ['undefined', 'null', 'nan'].includes(clean.toLowerCase())) return fallback;
  return clean;
}

function createComboCardHTML(combo) {
  const isCombo = Boolean(combo.isCombo || combo.type === 'combo');
  combo.title = safeOfferText(combo.title, safeOfferText(combo.name, isCombo ? 'Combo Promocional' : 'Promoción Especial'));
  combo.description = combo.description || combo.tagline || '';
  combo.badge = combo.badge || (isCombo ? 'COMBO ESTRELLA' : 'REBAJA FLASH');
  combo.productName = combo.productName || combo.product?.name || combo.name || 'Producto en promoción';
  combo.image = combo.image || combo.image_url || combo.product?.image || '';
  const items = Array.isArray(combo.items) ? combo.items.slice(0, 3) : [];
  const includedItemsText = items.map(i => safeOfferText(i.name, 'Producto incluido')).join(", ");
  
  let waMsg = '';
  if (isCombo) {
    waMsg = window.CONFIG?.whatsappTemplates?.comboQuote
      ? window.CONFIG.whatsappTemplates.comboQuote(combo.title, includedItemsText)
      : `¡Hola El Vecino! Me interesa cotizar el combo: ${combo.title}`;
  } else {
    waMsg = `¡Hola El Vecino! Me interesa la oferta con rebaja de: ${combo.productName || combo.title}.`;
  }
  const waLink = getWhatsAppLink(waMsg);
  const detailUrl = `./client/modules/promociones/promociones-detalle.html?id=${encodeURIComponent(combo.id)}`;
  const iconName = isCombo ? 'auto_awesome' : 'percent';
  const badgeClass = combo.badgeColor || (isCombo ? 'neon-magenta' : 'neon-cyan');

  return `
    <article class="combo-card combo-card-duo">
      <div class="combo-duo-img-box" onclick="window.location.href='${detailUrl}'" style="cursor: pointer; display: flex; align-items: center; justify-content: center; background: #FFFFFF; height: 130px; position: relative;" title="Ver detalle de la promoción">
        ${combo.image ? `
          <img class="combo-duo-img" src="${combo.image}" alt="${combo.title}" loading="lazy" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
          <div class="no-img-placeholder" style="display: none; height: 180px; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size: 52px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${combo.icon || iconName}</span>
            <span style="font-size: 11px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen</span>
          </div>
        ` : `
          <div class="no-img-placeholder" style="display: flex; height: 180px; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
            <span class="material-symbols-outlined" style="font-size: 52px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${combo.icon || iconName}</span>
            <span style="font-size: 11px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen</span>
          </div>
        `}
        <div class="combo-duo-badges">
            <span class="material-symbols-outlined">${iconName}</span>
            <span>${combo.badge || (isCombo ? 'COMBO BODEGA' : 'REBAJA FLASH')}</span>
          </span>
        </div>
      </div>

      <div class="combo-duo-body">
        <h3 class="combo-duo-title" onclick="window.location.href='${detailUrl}'" style="cursor: pointer;" title="Ver detalle de la promoción">${combo.title}</h3>
        <p class="combo-duo-tagline">${combo.description || combo.tagline || ''}</p>

        ${isCombo ? (items.length > 0 ? `
          <span class="combo-duo-inclusions-label">Equipos Incluidos:</span>
          <div class="combo-duo-inclusions">
            ${items.map(item => `
              <div class="combo-duo-inclusion-item">
                <div class="combo-duo-thumb-wrap">
                  <img class="combo-duo-thumb" src="${item.image || combo.image}" alt="${item.name}" loading="lazy">
                </div>
                <div class="combo-duo-inclusion-info">
                  <span class="combo-duo-inclusion-name" title="${item.name}">${item.name}</span>
                </div>
              </div>
            `).join("")}
          </div>
        ` : '') : `
          <span class="combo-duo-inclusions-label" style="color: var(--neon-cyan);">Producto en Rebaja Especial:</span>
          <div class="combo-duo-inclusions">
            <div class="combo-duo-inclusion-item" style="border-left-color: var(--neon-cyan);">
              <div class="combo-duo-thumb-wrap">
                <img class="combo-duo-thumb" src="${combo.image}" alt="${combo.title}" loading="lazy">
              </div>
              <div class="combo-duo-inclusion-info">
                <span class="combo-duo-inclusion-name" title="${combo.productName || combo.title}">${combo.productName || combo.title}</span>
                <span class="combo-duo-inclusion-detail" style="color: var(--neon-cyan); font-weight: bold;">Beneficio: ${combo.badge || 'Descuento Especial'}</span>
              </div>
            </div>
          </div>
        `}

        <div class="combo-duo-footer">
          <a href="${detailUrl}" class="btn btn-outline btn-combo-quote" style="color: var(--pure-white); border-color: rgba(255,255,255,0.2); flex: 1; justify-content: center;" title="Ver ficha completa">
            <span class="material-symbols-outlined">visibility</span>
            <span>Ver detalle</span>
          </a>
          <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn btn-neon-cyan btn-combo-quote" style="flex: 1; justify-content: center;">
            <span class="material-symbols-outlined">chat</span>
            <span>${isCombo ? 'Cotizar Combo' : 'Cotizar Rebaja'}</span>
          </a>
        </div>
      </div>
    </article>
  `;
}

function createPromotionHeroCardHTML(combo) {
  const isCombo = Boolean(combo.isCombo || combo.type === 'combo');
  const items = Array.isArray(combo.items) ? combo.items.slice(0, 3) : [];
  const includedItemsText = items.map(i => safeOfferText(i.name, 'Producto incluido')).join(", ");
  
  let waMsg = '';
  if (isCombo) {
    waMsg = window.CONFIG?.whatsappTemplates?.comboQuote
      ? window.CONFIG.whatsappTemplates.comboQuote(combo.title, includedItemsText)
      : `¡Hola El Vecino! Me interesa cotizar el combo: ${combo.title}`;
  } else {
    waMsg = `¡Hola El Vecino! Me interesa la oferta con rebaja de: ${combo.productName || combo.title}.`;
  }
  const waLink = getWhatsAppLink(waMsg);
  const detailUrl = `./client/modules/promociones/promociones-detalle.html?id=${encodeURIComponent(combo.id)}`;
  const iconName = isCombo ? 'auto_awesome' : 'percent';
  const badgeClass = combo.badgeColor || (isCombo ? 'neon-magenta' : 'neon-cyan');

  return `
    <article class="combo-card combo-card-hero">
      <div class="combo-grid">
        <div class="combo-content-side">
          <div class="combo-badge-row">
            <span class="badge badge-${badgeClass}">
              <span class="material-symbols-outlined">${iconName}</span>
              <span>${combo.badge || (isCombo ? 'COMBO MAYORISTA' : 'REBAJA FLASH')}</span>
            </span>
          </div>
          <h3 class="combo-title" onclick="window.location.href='${detailUrl}'" style="cursor: pointer;" title="Ver detalle de la promoción">${combo.title}</h3>
          <p class="combo-tagline">${combo.description || combo.tagline || ''}</p>

          ${isCombo ? (items.length > 0 ? `
            <div class="combo-inclusions">
              ${items.map(item => `
                <div class="combo-inclusion-item">
                  <div class="combo-inclusion-thumb-wrap">
                    <img class="combo-inclusion-thumb" src="${item.image || combo.image}" alt="${item.name}" loading="lazy">
                  </div>
                  <div class="combo-inclusion-content">
                    <span class="combo-inclusion-name">${item.name}</span>
                  </div>
                </div>
              `).join("")}
            </div>
          ` : '') : `
            <div class="combo-inclusions">
              <div class="combo-inclusion-item" style="border-left: 2px solid var(--neon-cyan);">
                <div class="combo-inclusion-thumb-wrap">
                  <img class="combo-inclusion-thumb" src="${combo.image}" alt="${combo.title}" loading="lazy">
                </div>
                <div class="combo-inclusion-content">
                  <span class="combo-inclusion-name">${combo.productName || combo.title}</span>
                  <span class="combo-duo-inclusion-detail" style="color: var(--neon-cyan); font-weight: bold;">Beneficio: ${combo.badge || 'Descuento Especial'}</span>
                </div>
              </div>
            </div>
          `}

          <div class="flex flex-wrap gap-sm" style="margin-top: 1rem;">
            <a href="${detailUrl}" class="btn btn-outline btn-lg">
              <span class="material-symbols-outlined">visibility</span>
              <span>Ver detalle completo</span>
            </a>
            <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn btn-neon-cyan btn-lg">
              <span class="material-symbols-outlined">chat</span>
              <span>${isCombo ? 'Cotizar Combo por WhatsApp' : 'Cotizar Rebaja por WhatsApp'}</span>
            </a>
          </div>
        </div>

        <div class="combo-img-box" onclick="window.location.href='${detailUrl}'" style="cursor: pointer; display: flex; align-items: center; justify-content: center; min-height: 240px; background: #FFFFFF; position: relative;" title="Ver detalle de la promoción">
          ${combo.image ? `
            <img class="combo-img" src="${combo.image}" alt="${combo.title}" loading="lazy" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
            <div class="no-img-placeholder" style="display: none; height: 100%; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
              <span class="material-symbols-outlined" style="font-size: 64px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${combo.icon || 'auto_awesome'}</span>
              <span style="font-size: 12px; margin-top: 8px; letter-spacing: 0.05em;">Sin Imagen</span>
            </div>
          ` : `
            <div class="no-img-placeholder" style="display: flex; height: 100%; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
              <span class="material-symbols-outlined" style="font-size: 64px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${combo.icon || 'auto_awesome'}</span>
              <span style="font-size: 12px; margin-top: 8px; letter-spacing: 0.05em;">Sin Imagen</span>
            </div>
          `}
          <div class="combo-img-badge-overlay">
            <span class="badge badge-${badgeClass}">Lote Sellado Mayorista</span>
          </div>
        </div>
      </div>
    </article>
  `;
}

function renderCombosCarousel(container, combos) {
  const n = combos.length;
  const cloneCount = Math.min(3, n);
  const prefixClones = combos.slice(-cloneCount);
  const suffixClones = combos.slice(0, cloneCount);
  const allSlides = [...prefixClones, ...combos, ...suffixClones];

  container.className = "combos-container layout-carousel";
  container.innerHTML = `
    <div class="combos-carousel-wrapper" id="combosCarouselWrapper">
      <button type="button" class="combos-carousel-arrow combos-carousel-arrow-prev" id="combosCarouselPrevBtn" aria-label="Combo anterior">
        <span class="material-symbols-outlined">chevron_left</span>
      </button>

      <div class="combos-carousel-viewport" id="combosCarouselViewport">
        <div class="combos-carousel-track" id="combosCarouselTrack">
          ${allSlides.map(c => `
            <div class="combos-carousel-slide">
              ${createComboCardHTML(c)}
            </div>
          `).join("")}
        </div>
      </div>

      <button type="button" class="combos-carousel-arrow combos-carousel-arrow-next" id="combosCarouselNextBtn" aria-label="Siguiente combo">
        <span class="material-symbols-outlined">chevron_right</span>
      </button>
    </div>
  `;

  const track = document.getElementById("combosCarouselTrack");
  const prevBtn = document.getElementById("combosCarouselPrevBtn");
  const nextBtn = document.getElementById("combosCarouselNextBtn");
  if (!track) return;

  let currentIndex = cloneCount;
  let isAnimating = false;

  function getStep() {
    if (!track.children.length) return 0;
    if (track.children.length > 1) {
      const rect0 = track.children[0].getBoundingClientRect();
      const rect1 = track.children[1].getBoundingClientRect();
      const diff = rect1.left - rect0.left;
      if (diff > 0) return diff;
    }
    return track.children[0].getBoundingClientRect().width;
  }

  function updatePosition(withTransition = true) {
    const step = getStep();
    if (step <= 0) return;
    track.style.transition = withTransition ? "transform 0.55s cubic-bezier(0.25, 1, 0.5, 1)" : "none";
    track.style.transform = `translateX(-${currentIndex * step}px)`;
  }

  requestAnimationFrame(() => updatePosition(false));

  function move(dir) {
    if (isAnimating) return;
    isAnimating = true;
    currentIndex += dir;
    updatePosition(true);
  }

  track.addEventListener("transitionend", () => {
    if (currentIndex >= cloneCount + n) {
      currentIndex = cloneCount;
      updatePosition(false);
    } else if (currentIndex < cloneCount) {
      currentIndex = cloneCount + n - 1;
      updatePosition(false);
    }
    isAnimating = false;
  });

  if (prevBtn) prevBtn.addEventListener("click", () => move(-1));
  if (nextBtn) nextBtn.addEventListener("click", () => move(1));
}

function renderCombos() {
  const container = document.getElementById("combosContainer");
  const section = document.getElementById("seccion-promociones") || container?.closest("section");
  const heroPromoBtn = document.getElementById("heroPromotionsBtn");
  const combos = Array.isArray(backendCombosList) ? backendCombosList : [];
  const count = combos.length;

  if (count === 0) {
    if (section) section.style.display = "none";
    if (heroPromoBtn) heroPromoBtn.style.display = "none";
    if (container) {
      container.className = "combos-container";
      container.innerHTML = "";
    }
    return;
  }

  if (section) section.style.display = "";
  if (heroPromoBtn) heroPromoBtn.style.display = "";
  if (!container) return;

  if (count === 1 || count === 2) {
    container.className = "combos-container layout-stacked";
    container.innerHTML = combos.map(combo => createPromotionHeroCardHTML(combo)).join("");
    return;
  }

  renderCombosCarousel(container, combos);
}

// ==========================================================================
// SECCIÓN 3: CATEGORÍAS SHOWCASE (CARRUSEL DINÁMICO DESDE BACKEND)
// ==========================================================================
let categoriesCarouselAutoplay = null;

function renderCategoriesInTrack(categories) {
  const track = document.getElementById("catCarouselTrack");
  if (!track || !Array.isArray(categories) || !categories.length) return;

  track.innerHTML = categories.map(cat => `
    <a href="./client/modules/product/product.html?cat=${encodeURIComponent(cat.id)}" class="category-showcase-card" aria-label="Ver categoría ${cat.name}">
      <img src="${cat.image}" alt="${cat.name}" class="category-showcase-img" loading="lazy">
      <div class="category-showcase-overlay"></div>
      <div class="category-showcase-content">
        <h3 class="category-showcase-title">${cat.name}</h3>
        <p class="category-showcase-desc">${cat.description || 'Equipamiento de alta gama directo de bodega.'}</p>
        <span class="category-showcase-btn">
          <span>Ver categoría</span>
        </span>
      </div>
    </a>
  `).join("");

  initCategoriesCarousel();
}

function initCategoriesCarousel() {
  const viewport = document.getElementById("catCarouselViewport");
  const track = document.getElementById("catCarouselTrack");
  const prevBtns = [document.getElementById("catCarouselPrev"), document.getElementById("catCarouselFloatPrev")].filter(Boolean);
  const nextBtns = [document.getElementById("catCarouselNext"), document.getElementById("catCarouselFloatNext")].filter(Boolean);
  const wrapper = document.querySelector(".categories-carousel-wrapper") || viewport;

  if (!viewport || !track) return;

  const originalCards = Array.from(track.children);
  if (originalCards.length < 2) return;

  const numCols = Math.ceil(originalCards.length / 2);

  const createCloneSet = (label) => originalCards.map(c => {
    const clone = c.cloneNode(true);
    clone.setAttribute("data-clone", label);
    clone.setAttribute("aria-hidden", "true");
    return clone;
  });

  const prefix1 = createCloneSet("prefix-1");
  const prefix2 = createCloneSet("prefix-2");
  const suffix1 = createCloneSet("suffix-1");
  const suffix2 = createCloneSet("suffix-2");

  track.prepend(...prefix1, ...prefix2);
  track.append(...suffix1, ...suffix2);

  const baseIndex = numCols * 2;
  let currentColIndex = baseIndex;
  let isAnimating = false;
  let autoplayTimer = null;
  const AUTOPLAY_INTERVAL = 4000;

  function getColWidth() {
    const first = track.children[0];
    if (!first) return 330;
    const w = first.getBoundingClientRect().width;
    return w > 0 ? w : 330;
  }

  function updatePosition(withTransition = true) {
    const colWidth = getColWidth();
    if (colWidth <= 0) return;
    track.style.transition = withTransition ? "transform 0.65s cubic-bezier(0.25, 1, 0.5, 1)" : "none";
    track.style.transform = `translateX(-${currentColIndex * colWidth}px)`;
  }

  requestAnimationFrame(() => {
    updatePosition(false);
    startAutoplay();
  });

  function move(direction) {
    if (isAnimating) return;
    isAnimating = true;
    currentColIndex += direction;
    updatePosition(true);
  }

  function safeMove(direction) {
    move(direction);
    setTimeout(() => { isAnimating = false; }, 750);
  }

  track.addEventListener("transitionend", (e) => {
    if (e.target !== track) return;
    if (currentColIndex >= baseIndex + numCols) {
      currentColIndex -= numCols;
      updatePosition(false);
    } else if (currentColIndex < baseIndex) {
      currentColIndex += numCols;
      updatePosition(false);
    }
    isAnimating = false;
  });

  function startAutoplay() {
    stopAutoplay();
    autoplayTimer = setInterval(() => { safeMove(1); }, AUTOPLAY_INTERVAL);
  }

  function stopAutoplay() {
    if (autoplayTimer) {
      clearInterval(autoplayTimer);
      autoplayTimer = null;
    }
  }

  if (wrapper) {
    wrapper.addEventListener("mouseenter", stopAutoplay);
    wrapper.addEventListener("mouseleave", startAutoplay);
  }

  prevBtns.forEach(btn => btn.addEventListener("click", () => {
    safeMove(-1);
    stopAutoplay();
    startAutoplay();
  }));

  nextBtns.forEach(btn => btn.addEventListener("click", () => {
    safeMove(1);
    stopAutoplay();
    startAutoplay();
  }));

  window.addEventListener("resize", () => updatePosition(false), { passive: true });
}

// ==========================================================================
// SECCIÓN 4: PRODUCTOS DESTACADOS (BACKEND DJANGO)
// ==========================================================================
const MAX_FEATURED_PRODUCTS = 8;
let currentProductsList = [];
let currentCategoriesList = [];
let currentCategoryFilter = "todas";
let catalogSearchQuery = "";

function renderProductsGrid() {
  const container = document.getElementById("allProductsGrid");
  if (!container) return;

  let filtered = [...currentProductsList];

  // Filtrar si hay búsqueda
  if (catalogSearchQuery) {
    const q = catalogSearchQuery.toLowerCase().trim();
    filtered = filtered.filter(p =>
      (p.name && p.name.toLowerCase().includes(q)) ||
      (p.brand && p.brand.toLowerCase().includes(q)) ||
      (p.description && p.description.toLowerCase().includes(q))
    );
  }

  // Filtrar por categoría seleccionada
  if (currentCategoryFilter && currentCategoryFilter !== "todas" && currentCategoryFilter !== "all") {
    filtered = filtered.filter(p => {
      const target = String(currentCategoryFilter).toLowerCase();
      if (String(p.category).toLowerCase() === target) return true;
      if (Array.isArray(p.categories) && p.categories.some(c => String(c).toLowerCase() === target)) return true;
      if (Array.isArray(p.categories_detail) && p.categories_detail.some(cd => String(cd.id).toLowerCase() === target || String(cd.category_name).toLowerCase() === target)) return true;
      return false;
    });
  }

  // Tomar hasta 8 productos priorizando destacados
  const displayProducts = filtered.slice(0, MAX_FEATURED_PRODUCTS);

  if (displayProducts.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="material-symbols-outlined empty-state-icon">inventory_2</span>
        <h3 class="empty-state-title">No hay productos disponibles</h3>
        <p class="empty-state-text">Visita el catálogo técnico para consultar todo el inventario disponible.</p>
      </div>
    `;
    return;
  }

  if (window.ProductCard && typeof window.ProductCard.renderHTML === "function") {
    container.innerHTML = displayProducts.map(product => window.ProductCard.renderHTML(product)).join("");
  }
}

// ==========================================================================
// SECCIÓN 5: DOCK FLOTANTE DE WHATSAPP
// ==========================================================================
function renderFloatingDock() {
  const dock = document.getElementById("floatingDock");
  if (!dock) return;

  const generalMsg = "¡Hola El Vecino! Estoy explorando el catálogo web y requiero cotización y asesoría técnica de inventario disponible en bodega.";
  const waLink = getWhatsAppLink(generalMsg);

  dock.innerHTML = `
    <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="floating-whatsapp-btn" aria-label="Cotizar por WhatsApp">
      <span class="material-symbols-outlined">chat</span>
      <span>Cotizar por WhatsApp</span>
    </a>
  `;
}

// ==========================================================================
// MODAL DE PRODUCTO / FICHA TÉCNICA
// ==========================================================================
window.openProductModal = function(productId) {
  if (window.ProductModal && typeof window.ProductModal.open === "function") {
    window.ProductModal.open(productId);
    return;
  }

  const product = currentProductsList.find(p => String(p.id) === String(productId));
  if (!product) return;

  const modal = document.getElementById("productModal");
  const modalContent = document.getElementById("modalContent");
  if (!modal || !modalContent) return;

  const waMsg = window.CONFIG?.whatsappTemplates?.productQuote
    ? window.CONFIG.whatsappTemplates.productQuote(product.name)
    : `¡Hola El Vecino! Me interesa cotizar: ${product.name}`;
  const waLink = getWhatsAppLink(waMsg);

  modalContent.innerHTML = `
    <div class="modal-content-grid">
      <div class="modal-img-box">
        <img class="modal-img" src="${product.image}" alt="${product.name}">
      </div>
      <div>
        <h2 class="section-title">${product.name}</h2>
        <p class="section-subtitle">${product.description || ''}</p>
        <div style="margin-top: 1.5rem;">
          <a href="${waLink}" target="_blank" rel="noopener noreferrer" class="btn btn-neon-cyan btn-lg w-full justify-center">
            <span class="material-symbols-outlined">chat</span>
            <span>Cotizar Ficha Técnica por WhatsApp</span>
          </a>
        </div>
      </div>
    </div>
  `;
  modal.classList.add("open");
};

window.closeProductModal = function() {
  const modal = document.getElementById("productModal");
  if (modal) modal.classList.remove("open");
};

// ==========================================================================
// CONEXIÓN DIRECTA CON BACKEND DJANGO
// ==========================================================================
async function loadBackendData() {
  try {
    const [products, categories, combos] = await Promise.all([
      window.ProductApi.getProducts().catch(err => {
        console.warn("[index.js] Error al cargar productos:", err);
        return [];
      }),
      window.ProductApi.getCategories().catch(err => {
        console.warn("[index.js] Error al cargar categorías:", err);
        return [];
      }),
      (window.ProductApi.getAllPromotions ? window.ProductApi.getAllPromotions() : window.ProductApi.getCombos()).catch(err => {
        console.warn("[index.js] Error al cargar ofertas y promociones:", err);
        return [];
      })
    ]);

    currentProductsList = products;
    currentCategoriesList = categories;
    backendCombosList = Array.isArray(combos) ? combos : [];
    window.backendCombos = backendCombosList;
    try {
      sessionStorage.setItem("el_vecino_has_promotions", backendCombosList.length > 0 ? "true" : "false");
    } catch (e) {}
    window.dispatchEvent(new CustomEvent("promotions:updated"));

    renderCombos();
    renderCategoriesInTrack(categories);
    renderProductsGrid();
  } catch (err) {
    console.error("[index.js] Error en la conexión inicial al backend:", err);
    backendCombosList = [];
    renderCombos();
  }
}

// ==========================================================================
// INICIALIZACIÓN PRINCIPAL (DOM READY)
// ==========================================================================
document.addEventListener("DOMContentLoaded", () => {
  initGlobalComponents();
  renderBenefits();
  renderFloatingDock();
  loadBackendData();

  // Cerrar modal al pulsar fuera de la tarjeta
  const modal = document.getElementById("productModal");
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) {
        window.closeProductModal();
      }
    });
  }
});
