/**
 * categorias.js - Explorador de Categorías y Líneas de Producto
 * Conexión exclusiva al backend Django REST Framework a través de ProductApi.
 */

document.addEventListener("DOMContentLoaded", () => {
  initCategoriasPage();
});

async function initCategoriasPage() {
  // Inicializar componentes globales
  if (window.Navbar && document.getElementById("navbar-mount")) {
    window.Navbar.mount("#navbar-mount", "categorias");
  }
  if (window.Footer && document.getElementById("footer-mount")) {
    window.Footer.mount("#footer-mount", "categorias");
  }
  setupWhatsAppFloatingBtn();

  // Cargar categorías del backend
  await loadCategories();
}

/**
 * Renderiza el estado de carga (skeletons) en el grid
 */
function renderLoadingSkeletons(container) {
  const badgeClasses = ['badge-neon-cyan', 'badge-electric-blue', 'badge-neon-magenta'];
  container.innerHTML = Array.from({ length: 6 }).map((_, i) => `
    <article class="category-card skeleton-card" style="opacity: 0.7; pointer-events: none;">
      <div class="category-card-img-wrap" style="background: linear-gradient(90deg, #1e293b 25%, #334155 50%, #1e293b 75%); background-size: 200% 100%; animation: shimmer 1.5s infinite;"></div>
      <div class="category-card-body">
        <div class="flex items-center justify-between gap-xs" style="margin-bottom: var(--space-xs);">
          <div style="height: 20px; width: 60%; background: #334155; border-radius: 4px;"></div>
          <span class="badge ${badgeClasses[i % badgeClasses.length]}">Cargando...</span>
        </div>
        <div style="height: 40px; width: 100%; background: #1e293b; border-radius: 4px; margin-bottom: var(--space-lg);"></div>
        <div style="height: 38px; width: 100%; background: #334155; border-radius: 8px;"></div>
      </div>
    </article>
  `).join("");
}

/**
 * Carga las categorías y el conteo de modelos desde el backend Django
 */
function resolveCategoryImageUrl(cat) {
  const rawUrl = cat.image || cat.image_url || cat.thumbnail || "";
  if (!rawUrl || typeof rawUrl !== "string") return "";
  const trimmed = rawUrl.trim();
  if (!trimmed) return "";
  if (/^(https?:\/\/|data:|blob:|\/|\.\.?\/)/i.test(trimmed)) {
    return trimmed;
  }
  return `./${trimmed}`;
}

const CATEGORIES_CACHE_KEY = "el_vecino_categories_cache_v1";

function readCategoriesCache() {
  try {
    const raw = sessionStorage.getItem(CATEGORIES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
  } catch (e) {
    return null;
  }
}

function writeCategoriesCache(categories) {
  try {
    if (Array.isArray(categories)) {
      sessionStorage.setItem(CATEGORIES_CACHE_KEY, JSON.stringify(categories));
    }
  } catch (e) {}
}

function renderCategoriesGrid(container, categories) {
  if (!categories || categories.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1; text-align: center; padding: var(--space-3xl) var(--space-md);">
        <span class="material-symbols-outlined empty-state-icon" style="font-size: 64px; color: var(--electric-blue); margin-bottom: var(--space-md);">category</span>
        <h3 class="empty-state-title" style="font-size: var(--font-size-2xl); font-weight: 800; margin-bottom: var(--space-sm);">No hay categorías registradas</h3>
        <p class="empty-state-text text-muted" style="max-width: 480px; margin: 0 auto var(--space-lg);">
          Actualmente no se encontraron líneas en bodega central. Por favor vuelve a consultar más tarde.
        </p>
        <a href="./index.html" class="btn btn-primary">Volver al Inicio</a>
      </div>
    `;
    return;
  }

  container.innerHTML = categories.map((cat, idx) => {
    const imgUrl = resolveCategoryImageUrl(cat);
    const count = Number(cat.products_count ?? 0) || 0;
    const targetUrl = `./client/modules/product/product.html?cat=${encodeURIComponent(cat.id)}`;
    const loadingMode = idx < 6 ? "eager" : "lazy";

    const placeholderHtml = `
      <div class="category-card-placeholder" style="display: ${imgUrl ? 'none' : 'flex'};">
        <span class="material-symbols-outlined">${cat.icon || 'inventory_2'}</span>
        <span>Sin imagen</span>
      </div>
    `;

    return `
      <article class="category-card" data-category-id="${cat.id}">
        <div class="category-card-img-wrap">
          <span class="category-count-badge">${count} ${count === 1 ? 'modelo' : 'modelos'}</span>
          ${imgUrl ? `
            <img
              class="category-card-img"
              src="${imgUrl}"
              alt="${cat.name}"
              loading="${loadingMode}"
              decoding="async"
              onerror="this.style.display='none'; if (this.nextElementSibling) this.nextElementSibling.style.display='flex';"
            >
          ` : ''}
          ${placeholderHtml}
        </div>
        <div class="category-card-body">
          <div class="flex items-center justify-between gap-xs" style="margin-bottom: var(--space-xs);">
            <h3 class="category-title">${cat.name}</h3>
          </div>
          <p class="text-muted" style="font-size: var(--font-size-sm); margin-bottom: var(--space-lg); flex: 1; line-height: 1.5;">
            ${cat.description || 'Equipamiento y productos seleccionados con disponibilidad directa en tienda y bodega.'}
          </p>
          <a href="${targetUrl}" class="btn btn-outline btn-full justify-between" aria-label="Ver fichas de ${cat.name}">
            <span>Ver Productos Relacionados</span>
            <span class="material-symbols-outlined">arrow_forward</span>
          </a>
        </div>
      </article>
    `;
  }).join("");
}

async function loadCategories() {
  const container = document.getElementById("categoryCardsGrid");
  if (!container) return;

  // 1. Pintar al instante desde caché de sesión si existe (evita el delay visual)
  const cached = readCategoriesCache();
  if (cached) {
    renderCategoriesGrid(container, cached);
  } else {
    renderLoadingSkeletons(container);
  }

  try {
    // 2. Consultar únicamente /categories/ (el backend ya incluye products_count exacto)
    const categories = window.ProductApi ? await window.ProductApi.getCategories() : [];
    writeCategoriesCache(categories);
    renderCategoriesGrid(container, categories);
  } catch (error) {
    console.error('[categorias.js] Error al cargar categorías del backend:', error);
    if (cached) return;
    container.innerHTML = `
      <div class="empty-state" style="grid-column: 1 / -1; text-align: center; padding: var(--space-3xl) var(--space-md);">
        <span class="material-symbols-outlined empty-state-icon" style="font-size: 64px; color: #ef4444; margin-bottom: var(--space-md);">cloud_off</span>
        <h3 class="empty-state-title" style="font-size: var(--font-size-2xl); font-weight: 800; margin-bottom: var(--space-sm);">Error de conexión con bodega</h3>
        <p class="empty-state-text text-muted" style="max-width: 480px; margin: 0 auto var(--space-lg);">
          No pudimos conectar con el servidor backend para obtener las categorías (${error.message || 'Error de red'}).
        </p>
        <button onclick="loadCategories()" class="btn btn-primary">
          <span class="material-symbols-outlined">refresh</span>
          <span>Reintentar</span>
        </button>
      </div>
    `;
  }
}

/**
 * Configuración del botón flotante de WhatsApp
 */
function setupWhatsAppFloatingBtn() {
  const dock = document.getElementById("floatingDock");
  if (!dock) return;

  const phone = window.CONFIG?.whatsappNumber || '584247544521';
  const msg = window.CONFIG?.whatsappTemplates?.generalQuote || '¡Hola El Vecino! Deseo consultar las líneas y categorías de productos disponibles.';
  const link = `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;

  dock.innerHTML = `
    <a href="${link}" target="_blank" rel="noopener noreferrer" class="floating-whatsapp-btn" title="Cotizar por WhatsApp">
      <span class="material-symbols-outlined">chat</span>
      <span>Cotizar WhatsApp</span>
    </a>
  `;
}

window.loadCategories = loadCategories;

