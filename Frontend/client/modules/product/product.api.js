/**
 * product.api.js - Service gateway connecting the product module screens with api.js
 * Conexión exclusiva a los endpoints del Backend Django REST Framework.
 */

const ProductApi = {
  /**
   * Helper para invocar Api.get asegurando compatibilidad global
   */
  async _get(endpoint, params = {}) {
    if (window.Api && typeof window.Api.get === 'function') {
      return await window.Api.get(endpoint, params);
    }
    const query = Object.keys(params).length ? '?' + new URLSearchParams(params).toString() : '';
    const apiBase = (window.CONFIG?.API_BASE_URL || 'https://api.comercializadoraelvecino.com/api').replace(/\/+$/, '');
    const res = await fetch(`${apiBase}${endpoint}${query}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    return await res.json();
  },

  /**
   * Helper para invocar Api.post asegurando compatibilidad global
   */
  async _post(endpoint, body = {}) {
    if (window.Api && typeof window.Api.post === 'function') {
      return await window.Api.post(endpoint, body);
    }
    const apiBase = (window.CONFIG?.API_BASE_URL || 'https://api.comercializadoraelvecino.com/api').replace(/\/+$/, '');
    const res = await fetch(`${apiBase}${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    return await res.json();
  },

  /**
   * Construye los parámetros de consulta para /products/ de forma uniforme
   */
  _buildProductParams(filters = {}) {
    const params = {};
    if (filters.page) {
      params.page = String(filters.page);
    }
    const pageSize = filters.page_size ?? filters.pageSize;
    if (pageSize) {
      params.page_size = String(pageSize);
    }
    if (filters.category && filters.category !== 'all' && filters.category !== 'todas') {
      params.category = filters.category;
    }
    const subCategory = filters.sub_category ?? filters.subcategory ?? filters.subcat;
    if (subCategory && subCategory !== 'all' && subCategory !== 'todas') {
      params.sub_category = subCategory;
    }
    if (filters.brand && filters.brand !== 'all') {
      params.brand = filters.brand;
    }
    if (filters.search && String(filters.search).trim()) {
      params.search = String(filters.search).trim();
    }
    if (filters.is_feature_product || filters.featuredOnly) {
      params.is_feature_product = 'true';
    }
    if (filters.min_price !== undefined && filters.min_price !== '' && filters.min_price !== null) {
      params.min_price = String(filters.min_price);
    }
    if (filters.max_price !== undefined && filters.max_price !== '' && filters.max_price !== null) {
      params.max_price = String(filters.max_price);
    }
    if (filters.status && filters.status !== 'active') {
      params.status = String(filters.status);
    }
    if (filters.ids || filters.product_ids) {
      params.ids = String(filters.ids || filters.product_ids);
      params.product_ids = String(filters.ids || filters.product_ids);
    }
    if (filters.ordering && filters.ordering !== 'default') {
      params.ordering = filters.ordering;
    }
    return params;
  },

  _normalizeProductsList(rawList) {
    if (!Array.isArray(rawList)) return [];
    return rawList.map(p => (window.Api?.normalizeProduct ? window.Api.normalizeProduct(p) : p));
  },

  /**
   * Obtiene una página de productos y los metadatos de paginación del backend Django
   * Soporta page, page_size, category, sub_category, brand, search, featured y ordering.
   */
  async getProductsPaginated(filters = {}) {
    const requestedPage = Math.max(1, Number(filters.page) || 1);
    const requestedPageSize = Math.max(1, Number(filters.page_size ?? filters.pageSize) || 12);

    try {
      const params = this._buildProductParams({
        ...filters,
        page: requestedPage,
        page_size: requestedPageSize
      });
      const response = await this._get('/products/', params);

      const pagination = window.Api?.extractPagination
        ? window.Api.extractPagination(response, requestedPage, requestedPageSize)
        : {
            total_items: Array.isArray(response?.results) ? (response.total_items ?? response.count ?? response.results.length) : 0,
            total_pages: Math.max(1, Number(response?.total_pages ?? 1)),
            current_page: Number(response?.current_page ?? requestedPage),
            page_size: Number(response?.page_size ?? requestedPageSize),
            next: response?.next || null,
            previous: response?.previous || null,
            results: Array.isArray(response?.results) ? response.results : (Array.isArray(response) ? response : [])
          };

      const normalizedResults = this._normalizeProductsList(pagination.results);

      const isUnfiltered = !params.category && !params.sub_category && !params.brand && !params.search && !params.is_feature_product;
      if (isUnfiltered && window.Storage && typeof window.Storage.saveProducts === 'function' && normalizedResults.length > 0) {
        window.Storage.saveProducts(normalizedResults);
      }

      return {
        ...pagination,
        results: normalizedResults
      };
    } catch (error) {
      console.error('[ProductApi] Error al obtener página de productos del backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene la lista de productos desde el backend Django (retrocompatible)
   * Soporta filtrado por categoría, subcategoría, marca, búsqueda, ordenamiento y destacados.
   */
  async getProducts(filters = {}) {
    try {
      const pageData = await this.getProductsPaginated({
        page: filters.page || 1,
        page_size: filters.page_size ?? filters.pageSize ?? 60,
        ...filters
      });
      return pageData.results;
    } catch (error) {
      console.error('[ProductApi] Error al obtener productos del backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene metadatos globales del catálogo (categorías, subcategorías, marcas y conteos reales)
   */
  async getFiltersMetadata(filters = {}) {
    try {
      const params = {};
      if (filters.category && filters.category !== 'all' && filters.category !== 'todas') {
        params.category = filters.category;
      }
      const subCategory = filters.sub_category ?? filters.subcategory ?? filters.subcat;
      if (subCategory && subCategory !== 'all' && subCategory !== 'todas') {
        params.sub_category = subCategory;
      }
      return await this._get('/products/filters-metadata/', params);
    } catch (error) {
      console.warn('[ProductApi] Error al obtener metadatos de filtros del backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene un producto por su ID directamente del Backend
   */
  async getProductById(id) {
    if (!id) return null;
    try {
      const response = await this._get(`/products/${id}/`);
      const raw = response?.data || response;
      if (!raw) return null;
      return window.Api?.normalizeProduct ? window.Api.normalizeProduct(raw) : raw;
    } catch (error) {
      console.error(`[ProductApi] Error al obtener el producto #${id} del backend:`, error);
      throw error;
    }
  },

  /**
   * Obtiene la lista de categorías registradas en el backend
   */
  async getCategories(params = {}) {
    try {
      const response = await this._get('/categories/', { page_size: 60, ...params });
      const rawCategories = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      const categories = rawCategories.map(c => window.Api?.normalizeCategory ? window.Api.normalizeCategory(c) : c);

      // Cachear categorías para uso transversal
      if (!params.search && window.Storage && typeof window.Storage.setItem === 'function') {
        window.Storage.setItem('el_vecino_categories_cache', JSON.stringify(categories));
      }

      return categories;
    } catch (error) {
      console.error('[ProductApi] Error al obtener categorías del backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene las subcategorías registradas en el backend
   */
  async getSubcategories(filters = {}) {
    try {
      const params = { page_size: 60 };
      if (filters.category && filters.category !== 'all' && filters.category !== 'todas') {
        params.category = filters.category;
      }
      if (filters.search && String(filters.search).trim()) {
        params.search = String(filters.search).trim();
      }
      const response = await this._get('/subcategories/', params);
      const rawSubcats = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      return rawSubcats.map(s => ({
        ...s,
        id: s.id,
        name: s.sub_category_name || s.name || 'Subcategoría',
        sub_category_name: s.sub_category_name || s.name
      }));
    } catch (error) {
      console.error('[ProductApi] Error al obtener subcategorías del backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene los productos destacados desde el endpoint dedicado del backend
   */
  async getFeatured() {
    try {
      const response = await this._get('/featured-products/');
      const raw = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      if (Array.isArray(raw) && raw.length > 0) {
        return raw.map(p => window.Api?.normalizeProduct ? window.Api.normalizeProduct(p) : p);
      }
    } catch (e) {
      console.warn('[ProductApi] Intentando obtener destacados vía /products/?is_feature_product=true:', e.message);
    }
    return this.getProducts({ is_feature_product: true });
  },

  /**
   * Obtiene los combos y paquetes activos desde el backend
   */
  async getCombos() {
    try {
      const response = await this._get('/promotions/combos/');
      const rawCombos = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      return rawCombos
        .filter(pr => pr && pr.is_active !== false)
        .map(pr => window.Api?.normalizePromotion ? window.Api.normalizePromotion(pr) : pr);
    } catch (error) {
      console.error('[ProductApi] Error al obtener combos del backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene las promociones con descuento (productos individuales con rebaja)
   */
  async getDiscountedPromotions() {
    try {
      const response = await this._get('/promotions/discounted-promotions/');
      const raw = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      return raw
        .filter(pr => pr && pr.is_active !== false)
        .map(pr => window.Api?.normalizePromotion ? window.Api.normalizePromotion(pr) : pr);
    } catch (error) {
      console.warn('[ProductApi] Error al obtener promociones con descuento:', error.message);
      return [];
    }
  },

  /**
   * Obtiene la totalidad de promociones activas (combos + productos con rebaja)
   */
  async getAllPromotions() {
    try {
      const [combos, discounts] = await Promise.all([
        this.getCombos().catch(() => []),
        this.getDiscountedPromotions().catch(() => [])
      ]);
      return [...combos, ...discounts];
    } catch (error) {
      console.error('[ProductApi] Error al obtener listado unificado de promociones:', error);
      throw error;
    }
  },

  /**
   * Registra una vista atómica del producto en el backend (incrementa métricas)
   */
  async registerView(id) {
    if (!id) return null;
    try {
      return await this._post(`/products/${id}/view/`, {});
    } catch (e) {
      console.warn(`[ProductApi] No se pudo registrar vista en backend para #${id}:`, e.message);
      return null;
    }
  },

  /**
   * Obtiene las reseñas públicas analizadas del producto desde el backend
   */
  async getReviews(id) {
    if (!id) return [];
    try {
      const response = await this._get(`/products/${id}/reviews/`);
      const raw = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      return Array.isArray(raw) ? raw : [];
    } catch (e) {
      console.warn(`[ProductApi] No se pudieron obtener reseñas para #${id}:`, e.message);
      return [];
    }
  },

  /**
   * Envía un nuevo comentario/reseña al backend para análisis de sentimiento automático
   */
  async createReview(id, comment, customerName) {
    if (!id || !comment) return null;
    try {
      return await this._post(`/products/${id}/reviews/`, { comment, customer_name: customerName });
    } catch (e) {
      console.error(`[ProductApi] Error enviando reseña al backend para #${id}:`, e);
      throw e;
    }
  }
};

if (typeof window !== 'undefined') {
  window.ProductApi = ProductApi;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ProductApi;
}
