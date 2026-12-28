/**
 * product.js - Catalog controller connecting view with product.api.js
 * Comercializadora EL VECINO - Electric Neo-Tech
 * Conectado 100% con paginación, filtros, búsqueda y ordenamiento del Backend Django.
 */

document.addEventListener('DOMContentLoaded', () => {
  if (window.Navbar) window.Navbar.mount('#navbar-mount', 'catalogo');
  if (window.Footer) window.Footer.mount('#footer-mount', 'catalogo');

  // DOM Elements
  const productsContainer = document.getElementById('productsContainer');
  const paginationContainer = document.getElementById('catalogPagination');
  const resultsAnchor = document.getElementById('catalogResultsAnchor');
  const searchInput = document.getElementById('catalogSearchInput');
  const searchClearBtn = document.getElementById('catalogSearchClear');
  const sortSelect = document.getElementById('catalogSortSelect');
  const pageSizeSelect = document.getElementById('catalogPageSizeSelect');
  const resultsCount = document.getElementById('resultsCount');
  const inStockFilter = document.getElementById('filterInStock');
  const featuredFilter = document.getElementById('filterFeatured');
  const btnResetFilters = document.getElementById('btnResetFilters');

  // Desktop Sidebar Filter Containers
  const sidebarCategoryList = document.getElementById('sidebarCategoryList');
  const sidebarSubcategoryList = document.getElementById('sidebarSubcategoryList');
  const sidebarBrandList = document.getElementById('sidebarBrandList');

  // Mobile Dropdown Selects
  const mobileCategorySelect = document.getElementById('mobileCategorySelect');
  const mobileSubcategorySelect = document.getElementById('mobileSubcategorySelect');
  const mobileBrandSelect = document.getElementById('mobileBrandSelect');

  const urlParams = new URLSearchParams(window.location.search);
  const initialPage = Math.max(1, parseInt(urlParams.get('page') || '1', 10) || 1);
  const initialPageSize = Math.max(1, parseInt(urlParams.get('page_size') || '12', 10) || 12);
  const allowedPageSizes = [12, 24, 36, 48];

  const state = {
    page: initialPage,
    pageSize: allowedPageSizes.includes(initialPageSize) ? initialPageSize : 12,
    category: (urlParams.get('cat') || urlParams.get('category') || 'all').trim() || 'all',
    subcategory: (urlParams.get('subcat') || urlParams.get('sub_category') || 'all').trim() || 'all',
    brand: (urlParams.get('brand') || 'all').trim() || 'all',
    search: (urlParams.get('q') || urlParams.get('search') || '').trim(),
    featuredOnly: ['true', '1', 'yes'].includes(String(urlParams.get('featured') || '').toLowerCase()),
    inStockOnly: false,
    minPrice: (urlParams.get('min_price') || '').trim(),
    maxPrice: (urlParams.get('max_price') || '').trim(),
    status: (urlParams.get('status') || 'active').trim() || 'active',
    ids: (urlParams.get('ids') || urlParams.get('product_ids') || '')
      .split(',')
      .map(value => value.trim())
      .filter(Boolean),
    includePrices: !['false', '0', 'no'].includes(String(urlParams.get('include_prices') || 'true').toLowerCase()),
    ordering: urlParams.get('ordering') || 'default',
    totalItems: 0,
    totalPages: 1,
    products: [],
    totalCatalogProducts: 0,
    categories: [],
    subcategories: [],
    brands: []
  };

  let activeProductsRequestId = 0;
  let activeMetadataRequestId = 0;
  let searchDebounceTimer = null;

  // Sincronizar controles iniciales con los query params
  if (searchInput) {
    searchInput.value = state.search;
    toggleSearchClearButton();
  }
  if (sortSelect) {
    const validSorts = ['default', 'popular', 'price-asc', 'price-desc'];
    state.ordering = validSorts.includes(state.ordering) ? state.ordering : 'default';
    sortSelect.value = state.ordering;
  }
  if (pageSizeSelect) {
    pageSizeSelect.value = String(state.pageSize);
  }
  if (featuredFilter) {
    featuredFilter.checked = state.featuredOnly;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toggleSearchClearButton() {
    if (!searchClearBtn || !searchInput) return;
    const hasValue = Boolean(searchInput.value.trim());
    searchClearBtn.classList.toggle('hidden', !hasValue);
  }

  function getBackendOrdering() {
    const map = {
      default: '-ranking_score,-id',
      popular: '-total_views,-id',
      'price-asc': 'price,-id',
      'price-desc': '-price,-id'
    };
    return map[state.ordering] || '-ranking_score,-id';
  }

  function isOptionActive(selectedValue, optionValue, optionLabel = '') {
    const sel = String(selectedValue ?? 'all').trim().toLowerCase();
    const val = String(optionValue ?? '').trim().toLowerCase();
    const lbl = String(optionLabel ?? '').trim().toLowerCase();
    if (sel === 'all' || sel === 'todas') return false;
    return sel === val || (lbl && sel === lbl);
  }

  function syncBrowserUrl() {
    try {
      const nextParams = new URLSearchParams();
      if (state.page > 1) nextParams.set('page', String(state.page));
      if (state.pageSize !== 12) nextParams.set('page_size', String(state.pageSize));
      if (state.category && state.category !== 'all') nextParams.set('cat', state.category);
      if (state.subcategory && state.subcategory !== 'all') nextParams.set('subcat', state.subcategory);
      if (state.brand && state.brand !== 'all') nextParams.set('brand', state.brand);
      if (state.search) nextParams.set('q', state.search);
      if (state.featuredOnly) nextParams.set('featured', 'true');
      if (state.minPrice) nextParams.set('min_price', state.minPrice);
      if (state.maxPrice) nextParams.set('max_price', state.maxPrice);
      if (state.status && state.status !== 'active') nextParams.set('status', state.status);
      if (state.ids.length > 0) nextParams.set('ids', state.ids.join(','));
      if (!state.includePrices) nextParams.set('include_prices', 'false');
      if (state.ordering && state.ordering !== 'default') nextParams.set('ordering', state.ordering);
      const query = nextParams.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignorar si el navegador restringe history.replaceState (ej. file://)
    }
  }

  /**
   * Renderiza de forma unificada listas de filtros en el sidebar desktop y selects móviles
   */
  function renderFilterGroup({
    desktopContainer,
    mobileSelect,
    allLabel,
    mobileAllLabel,
    allIcon,
    allCount,
    items,
    itemIcon,
    activeValue,
    dataAttr,
    onSelect
  }) {
    const isAllActive = !activeValue || activeValue === 'all' || activeValue === 'todas';

    if (desktopContainer) {
      let html = `
        <button type="button" class="filter-option-btn ${isAllActive ? 'active' : ''}" data-${dataAttr}="all">
          <div class="filter-option-btn-content">
            <span class="material-symbols-outlined text-[16px]">${allIcon}</span>
            <span>${escapeHtml(allLabel)}</span>
          </div>
          <span class="filter-option-count">${Number(allCount || 0)}</span>
        </button>
      `;

      items.filter(item => Number(item.products_count ?? item.count ?? 0) > 0).forEach(item => {
        const val = String(item.value ?? item.id ?? item.name);
        const label = String(item.name ?? val);
        const count = Number(item.products_count ?? item.count ?? 0);
        const isActive = isOptionActive(activeValue, val, label);

        html += `
          <button type="button" class="filter-option-btn ${isActive ? 'active' : ''}" data-${dataAttr}="${escapeHtml(val)}">
            <div class="filter-option-btn-content">
              <span class="material-symbols-outlined text-[16px]">${itemIcon}</span>
              <span title="${escapeHtml(label)}">${escapeHtml(label)}</span>
            </div>
            <span class="filter-option-count">${count}</span>
          </button>
        `;
      });

      desktopContainer.innerHTML = html;

      desktopContainer.querySelectorAll('.filter-option-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          onSelect(btn.getAttribute(`data-${dataAttr}`) || 'all');
        });
      });
    }

    if (mobileSelect) {
      let options = `<option value="all">${escapeHtml(mobileAllLabel)} (${Number(allCount || 0)})</option>`;
      let matchedValue = 'all';

      items.filter(item => Number(item.products_count ?? item.count ?? 0) > 0).forEach(item => {
        const val = String(item.value ?? item.id ?? item.name);
        const label = String(item.name ?? val);
        const count = Number(item.products_count ?? item.count ?? 0);
        const isSelected = isOptionActive(activeValue, val, label);
        if (isSelected) matchedValue = val;
        options += `<option value="${escapeHtml(val)}" ${isSelected ? 'selected' : ''}>${escapeHtml(label)} (${count})</option>`;
      });

      mobileSelect.innerHTML = options;
      mobileSelect.value = matchedValue;
    }
  }

  function renderAllFilters() {
    renderFilterGroup({
      desktopContainer: sidebarCategoryList,
      mobileSelect: mobileCategorySelect,
      allLabel: 'Todas las Líneas',
      mobileAllLabel: 'Todas las Categorías',
      allIcon: 'grid_view',
      allCount: state.totalCatalogProducts,
      items: state.categories,
      itemIcon: 'inventory_2',
      activeValue: state.category,
      dataAttr: 'cat',
      onSelect: (selected) => {
        state.category = selected;
        state.subcategory = 'all';
        state.brand = 'all';
        state.page = 1;
        refreshCatalogWithMetadata();
      }
    });

    const totalSubcatProducts = state.subcategories.reduce((acc, s) => acc + Number(s.products_count || 0), 0);
    renderFilterGroup({
      desktopContainer: sidebarSubcategoryList,
      mobileSelect: mobileSubcategorySelect,
      allLabel: 'Todas las Subcategorías',
      mobileAllLabel: 'Todas las Subcategorías',
      allIcon: 'label',
      allCount: state.subcategories.length > 0 ? totalSubcatProducts : 0,
      items: state.subcategories,
      itemIcon: 'subdirectory_arrow_right',
      activeValue: state.subcategory,
      dataAttr: 'subcat',
      onSelect: (selected) => {
        state.subcategory = selected;
        state.brand = 'all';
        state.page = 1;
        refreshCatalogWithMetadata();
      }
    });

    const totalBrandsProducts = state.brands.reduce((acc, b) => acc + Number(b.products_count || 0), 0);
    renderFilterGroup({
      desktopContainer: sidebarBrandList,
      mobileSelect: mobileBrandSelect,
      allLabel: 'Todas las Marcas',
      mobileAllLabel: 'Todas las Marcas',
      allIcon: 'verified',
      allCount: totalBrandsProducts,
      items: state.brands,
      itemIcon: 'check_circle',
      activeValue: state.brand,
      dataAttr: 'brand',
      onSelect: (selected) => {
        state.brand = selected;
        state.page = 1;
        renderAllFilters();
        loadProductsPage();
      }
    });
  }

  /**
   * Consulta en el backend categorías, subcategorías, marcas y conteos reales globales
   */
  async function loadFiltersMetadata() {
    const reqId = ++activeMetadataRequestId;

    try {
      if (typeof window.ProductApi.getFiltersMetadata === 'function') {
        const meta = await window.ProductApi.getFiltersMetadata({
          category: state.category,
          sub_category: state.subcategory
        });
        if (reqId !== activeMetadataRequestId) return;

        state.totalCatalogProducts = Number(meta?.total_products ?? 0);
        state.categories = Array.isArray(meta?.categories)
          ? meta.categories.map(c => ({ ...c, value: String(c.id), name: c.category_name || c.name }))
          : [];
        state.subcategories = Array.isArray(meta?.subcategories)
          ? meta.subcategories.map(s => ({ ...s, value: String(s.id), name: s.sub_category_name || s.name }))
          : [];
        state.brands = Array.isArray(meta?.brands)
          ? meta.brands.map(b => ({ ...b, value: b.value || b.name, name: b.name }))
          : [];
        renderAllFilters();
        return;
      }
    } catch (err) {
      console.warn('[product.js] Fallback de metadatos de filtros:', err.message);
    }

    // Fallback usando /categories/ y /subcategories/ si /filters-metadata/ no estuviera disponible
    try {
      const [categories, subcategories] = await Promise.all([
        window.ProductApi.getCategories().catch(() => []),
        typeof window.ProductApi.getSubcategories === 'function'
          ? window.ProductApi.getSubcategories({ category: state.category }).catch(() => [])
          : Promise.resolve([])
      ]);
      if (reqId !== activeMetadataRequestId) return;

      state.categories = categories.map(c => ({ ...c, value: String(c.id), name: c.name || c.category_name }));
      state.subcategories = subcategories.map(s => ({ ...s, value: String(s.id), name: s.name || s.sub_category_name }));
      renderAllFilters();
    } catch (e) {
      console.warn('[product.js] No se pudieron cargar los filtros del catálogo:', e);
    }
  }

  function renderLoadingState() {
    if (productsContainer) {
      productsContainer.innerHTML = `
        <div class="col-span-full py-16 text-center text-outline">
          <span class="material-symbols-outlined text-4xl animate-spin text-electric-blue">progress_activity</span>
          <p class="mt-2 font-medium">Consultando catálogo en bodega...</p>
        </div>
      `;
    }
    if (paginationContainer) {
      paginationContainer.innerHTML = '';
    }
  }

  function renderErrorState() {
    if (resultsCount) {
      resultsCount.textContent = 'Error de conexión';
    }
    if (paginationContainer) {
      paginationContainer.innerHTML = '';
    }
    if (productsContainer) {
      productsContainer.innerHTML = `
        <div class="col-span-full py-12 text-center bg-white rounded-2xl border border-slate-border p-8">
          <span class="material-symbols-outlined text-4xl text-red-500">cloud_off</span>
          <h3 class="mt-2 font-bold text-lg text-deep-obsidian">No se pudo conectar con el catálogo</h3>
          <p class="text-sm text-gray-500 mt-1">Verifica que el servidor backend Django esté activo en el puerto 8000.</p>
          <button type="button" id="btnRetryCatalog" class="btn-card-quote mt-4 px-6">
            <span>Reintentar</span>
          </button>
        </div>
      `;
      const retryBtn = document.getElementById('btnRetryCatalog');
      if (retryBtn) {
        retryBtn.addEventListener('click', () => {
          loadFiltersMetadata();
          loadProductsPage();
        });
      }
    }
  }

  function updateResultsCounter(displayedCount) {
    if (!resultsCount) return;

    const total = state.totalItems;
    if (total === 0 || displayedCount === 0) {
      resultsCount.textContent = state.search
        ? `0 resultados para "${state.search}"`
        : '0 equipos disponibles';
      return;
    }

    const start = (state.page - 1) * state.pageSize + 1;
    const end = Math.min(total, start + displayedCount - 1);
    const label = `Mostrando ${start}–${end} de ${total} equipo${total === 1 ? '' : 's'}`;
    resultsCount.textContent = state.search ? `${label} para "${state.search}"` : label;
  }

  function renderProducts(products) {
    if (!productsContainer) return;

    updateResultsCounter(products.length);

    if (products.length === 0) {
      productsContainer.innerHTML = `
        <div class="col-span-full bg-white p-12 rounded-2xl border border-slate-border text-center flex flex-col items-center justify-center gap-3">
          <div class="w-16 h-16 rounded-2xl bg-slate-surface text-outline flex items-center justify-center">
            <span class="material-symbols-outlined text-3xl text-gray-400">search_off</span>
          </div>
          <h3 class="font-headline-sm text-deep-obsidian font-bold text-lg">No se encontraron productos</h3>
          <p class="text-sm text-gray-500 max-w-md">
            Prueba ajustando los filtros de categoría o marca, o limpiando los términos de búsqueda.
          </p>
          <button class="btn-card-quote mt-2 px-6" id="btnEmptyReset" type="button">
            <span>Restablecer Filtros</span>
          </button>
        </div>
      `;
      const btnEmptyReset = document.getElementById('btnEmptyReset');
      if (btnEmptyReset) {
        btnEmptyReset.addEventListener('click', resetAllFilters);
      }
      return;
    }

    productsContainer.innerHTML = products.map(prod => window.ProductCard.renderHTML(prod)).join('');
  }

  function renderPagination() {
    if (!paginationContainer) return;

    if (state.totalPages <= 1) {
      paginationContainer.innerHTML = '';
      return;
    }

    const pages = [];
    const current = state.page;
    const total = state.totalPages;
    const delta = 2;

    pages.push(1);
    const start = Math.max(2, current - delta);
    const end = Math.min(total - 1, current + delta);
    if (start > 2) pages.push('...');
    for (let i = start; i <= end; i += 1) pages.push(i);
    if (end < total - 1) pages.push('...');
    if (total > 1) pages.push(total);

    paginationContainer.innerHTML = `
      <button
        type="button"
        class="catalog-page-btn"
        data-page="${current - 1}"
        ${current <= 1 ? 'disabled' : ''}
      >
        <span class="material-symbols-outlined text-[18px]">chevron_left</span>
        <span>Anterior</span>
      </button>

      ${pages.map(p => {
        if (p === '...') {
          return `<span class="px-2 text-sm font-bold text-gray-400">…</span>`;
        }
        return `
          <button
            type="button"
            class="catalog-page-btn ${p === current ? 'active' : ''}"
            data-page="${p}"
            aria-current="${p === current ? 'page' : 'false'}"
          >
            ${p}
          </button>
        `;
      }).join('')}

      <button
        type="button"
        class="catalog-page-btn"
        data-page="${current + 1}"
        ${current >= total ? 'disabled' : ''}
      >
        <span>Siguiente</span>
        <span class="material-symbols-outlined text-[18px]">chevron_right</span>
      </button>
    `;

    paginationContainer.querySelectorAll('button[data-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextPage = parseInt(btn.dataset.page, 10);
        if (!Number.isFinite(nextPage) || nextPage < 1 || nextPage > state.totalPages || nextPage === state.page) {
          return;
        }
        state.page = nextPage;
        loadProductsPage({ scroll: true });
      });
    });
  }

  /**
   * Consulta al backend la página exacta de productos aplicando búsqueda, filtros y orden
   */
  async function loadProductsPage({ scroll = false } = {}) {
    const reqId = ++activeProductsRequestId;
    renderLoadingState();

    try {
      const pageData = await window.ProductApi.getProductsPaginated({
        page: state.page,
        page_size: state.pageSize,
        category: state.category,
        sub_category: state.subcategory,
        brand: state.brand,
        search: state.search,
        featuredOnly: state.featuredOnly,
        min_price: state.minPrice,
        max_price: state.maxPrice,
        status: state.status,
        ids: state.ids.join(','),
        ordering: getBackendOrdering()
      });

      if (reqId !== activeProductsRequestId) return;

      const totalPages = Math.max(1, Number(pageData?.total_pages || 1));
      if (state.page > totalPages && totalPages >= 1) {
        state.page = totalPages;
        loadProductsPage({ scroll });
        return;
      }

      let items = Array.isArray(pageData?.results) ? pageData.results : [];
      if (state.inStockOnly) {
        items = items.filter(p => p.inStock !== false);
      }

      state.products = items;
      state.totalItems = Number(pageData?.total_items ?? items.length);
      state.totalPages = totalPages;
      state.page = Math.max(1, Number(pageData?.current_page || state.page));

      if (!state.totalCatalogProducts && !state.category && !state.search) {
        state.totalCatalogProducts = state.totalItems;
      }

      renderProducts(state.products);
      renderPagination();
      syncBrowserUrl();

      if (scroll && resultsAnchor && typeof resultsAnchor.scrollIntoView === 'function') {
        resultsAnchor.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      if (reqId !== activeProductsRequestId) return;
      console.error('[product.js] Error cargando productos paginados del backend:', error);
      renderErrorState();
    }
  }

  function refreshCatalogWithMetadata() {
    loadFiltersMetadata();
    loadProductsPage();
  }

  function resetAllFilters() {
    clearTimeout(searchDebounceTimer);
    state.page = 1;
    state.category = 'all';
    state.subcategory = 'all';
    state.brand = 'all';
    state.search = '';
    state.inStockOnly = false;
    state.featuredOnly = false;
    state.minPrice = '';
    state.maxPrice = '';
    state.status = 'active';
    state.ids = [];
    state.includePrices = true;
    state.ordering = 'default';

    if (searchInput) searchInput.value = '';
    toggleSearchClearButton();
    if (inStockFilter) inStockFilter.checked = false;
    if (featuredFilter) featuredFilter.checked = false;
    if (sortSelect) sortSelect.value = 'default';

    refreshCatalogWithMetadata();
  }

  // Mobile Select Event Listeners
  if (mobileCategorySelect) {
    mobileCategorySelect.addEventListener('change', (e) => {
      state.category = e.target.value || 'all';
      state.subcategory = 'all';
      state.brand = 'all';
      state.page = 1;
      refreshCatalogWithMetadata();
    });
  }

  if (mobileSubcategorySelect) {
    mobileSubcategorySelect.addEventListener('change', (e) => {
      state.subcategory = e.target.value || 'all';
      state.brand = 'all';
      state.page = 1;
      refreshCatalogWithMetadata();
    });
  }

  if (mobileBrandSelect) {
    mobileBrandSelect.addEventListener('change', (e) => {
      state.brand = e.target.value || 'all';
      state.page = 1;
      renderAllFilters();
      loadProductsPage();
    });
  }

  // Búsqueda conectada al backend (con debounce para consultar todo el inventario)
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      toggleSearchClearButton();
      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        state.search = searchInput.value.trim();
        state.page = 1;
        loadProductsPage();
      }, 280);
    });

    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        clearTimeout(searchDebounceTimer);
        state.search = searchInput.value.trim();
        state.page = 1;
        loadProductsPage();
      }
    });
  }

  if (searchClearBtn && searchInput) {
    searchClearBtn.addEventListener('click', () => {
      clearTimeout(searchDebounceTimer);
      searchInput.value = '';
      toggleSearchClearButton();
      state.search = '';
      state.page = 1;
      loadProductsPage();
      searchInput.focus();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      state.ordering = sortSelect.value || 'default';
      state.page = 1;
      loadProductsPage();
    });
  }

  if (pageSizeSelect) {
    pageSizeSelect.addEventListener('change', () => {
      const nextSize = parseInt(pageSizeSelect.value, 10) || 12;
      state.pageSize = allowedPageSizes.includes(nextSize) ? nextSize : 12;
      state.page = 1;
      loadProductsPage();
    });
  }

  if (inStockFilter) {
    inStockFilter.addEventListener('change', () => {
      state.inStockOnly = Boolean(inStockFilter.checked);
      state.page = 1;
      loadProductsPage();
    });
  }

  if (featuredFilter) {
    featuredFilter.addEventListener('change', () => {
      state.featuredOnly = Boolean(featuredFilter.checked);
      state.page = 1;
      loadProductsPage();
    });
  }

  if (btnResetFilters) {
    btnResetFilters.addEventListener('click', resetAllFilters);
  }

  // Global search event listener (from Navbar)
  window.addEventListener('catalog:search', (e) => {
    clearTimeout(searchDebounceTimer);
    const nextQuery = String(e.detail?.query || '').trim();
    if (searchInput) {
      searchInput.value = nextQuery;
      toggleSearchClearButton();
    }
    state.search = nextQuery;
    state.page = 1;
    loadProductsPage();
  });

  // Cargar metadatos de filtros y primera página del catálogo en paralelo
  refreshCatalogWithMetadata();
});
