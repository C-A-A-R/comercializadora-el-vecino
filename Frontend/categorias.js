/**
 * categorias.js - Explorador de Categorías & Líneas Mayoristas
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
async function loadCategories() {
  const container = document.getElementById("categoryCardsGrid");
  if (!container) return;

  renderLoadingSkeletons(container);

  try {
    // Consultar categorías y productos en paralelo para conteo exacto
    const [categories, products] = await Promise.all([
      window.ProductApi ? window.ProductApi.getCategories() : Promise.resolve([]),
      window.ProductApi ? window.ProductApi.getProducts().catch(() => []) : Promise.resolve([])
    ]);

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

    // Calcular conteo de modelos por categoría
    const countsMap = {};
    if (Array.isArray(products)) {
      products.forEach(p => {
        let catId = null;
        if (p.category) {
          catId = typeof p.category === 'object' ? p.category.id : p.category;
        } else if (Array.isArray(p.categories_detail) && p.categories_detail.length) {
          catId = p.categories_detail[0].id;
        }
        if (catId) {
          countsMap[String(catId)] = (countsMap[String(catId)] || 0) + 1;
        }
      });
    }

    // Badges temáticos rotativos de estilo Neo-Tech
    const badgeThemes = [
      'badge-neon-cyan',
      'badge-electric-blue',
      'badge-neon-magenta',
      'badge-neon-amber'
    ];

    container.innerHTML = categories.map((cat, idx) => {
      const badgeClass = badgeThemes[idx % badgeThemes.length];
      const modelCount = countsMap[String(cat.id)] || (cat.count ? Number(cat.count) : 0);
      const countLabel = modelCount > 0 ? `${modelCount} ${modelCount === 1 ? 'Modelo' : 'Modelos'}` : 'Línea Oficial';
      const targetUrl = `./client/modules/product/product.html?cat=${encodeURIComponent(cat.id)}`;

      return `
        <article class="category-card" data-category-id="${cat.id}">
          <div class="category-card-img-wrap" style="display: flex; align-items: center; justify-content: center; background: rgba(15, 23, 42, 0.6);">
            ${cat.image ? `
              <img class="category-card-img" src="${cat.image}" alt="${cat.name}" loading="lazy" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
              <div class="no-img-placeholder" style="display: none; height: 100%; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
                <span class="material-symbols-outlined" style="font-size: 52px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${cat.icon || 'inventory_2'}</span>
                <span style="font-size: 11px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen</span>
              </div>
            ` : `
              <div class="no-img-placeholder" style="display: flex; height: 100%; width: 100%; align-items: center; justify-content: center; flex-direction: column; color: var(--text-muted);">
                <span class="material-symbols-outlined" style="font-size: 52px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${cat.icon || 'inventory_2'}</span>
                <span style="font-size: 11px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen</span>
              </div>
            `}
          </div>
          <div class="category-card-body">
            <div class="flex items-center justify-between gap-xs" style="margin-bottom: var(--space-xs);">
              <h3 class="category-title" style="font-size: var(--font-size-lg); font-weight: 700;">${cat.name}</h3>
              <span class="badge ${badgeClass}">${countLabel}</span>
            </div>
            <p class="text-muted" style="font-size: var(--font-size-sm); margin-bottom: var(--space-lg); flex: 1; line-height: 1.5;">
              ${cat.description || 'Equipamiento mayorista certificado con garantía oficial directa y entrega en bodega.'}
            </p>
            <a href="${targetUrl}" class="btn btn-outline btn-full justify-between" aria-label="Ver fichas de ${cat.name}">
              <span>Ver Fichas Técnicas</span>
              <span class="material-symbols-outlined">arrow_forward</span>
            </a>
          </div>
        </article>
      `;
    }).join("");

  } catch (error) {
    console.error('[categorias.js] Error al cargar categorías del backend:', error);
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

  const phone = window.CONFIG?.whatsappNumber || '584120000000';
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

