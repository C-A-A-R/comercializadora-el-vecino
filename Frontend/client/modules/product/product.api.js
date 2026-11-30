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
    const res = await fetch(`http://localhost:8000/api${endpoint}${query}`);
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
    const res = await fetch(`http://localhost:8000/api${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    return await res.json();
  },

  /**
   * Obtiene la lista de productos desde el backend Django
   * Soporta filtrado por categoría, búsqueda, ordenamiento y destacados.
   */
  async getProducts(filters = {}) {
    try {
      const params = {};
      if (filters.category && filters.category !== 'all' && filters.category !== 'todas') {
        params.category = filters.category;
      }
      if (filters.brand && filters.brand !== 'all') {
        params.brand = filters.brand;
      }
      if (filters.search) {
        params.search = filters.search;
      }
      if (filters.is_feature_product || filters.featuredOnly) {
        params.is_feature_product = 'true';
      }
      if (filters.ordering) {
        params.ordering = filters.ordering;
      }

      const response = await this._get('/products/', params);
      const rawProducts = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      const products = rawProducts.map(p => window.Api?.normalizeProduct ? window.Api.normalizeProduct(p) : p);

      // Guardar en Storage para disponibilidad reactiva del Navbar, Carrito y Modal
      if (window.Storage && typeof window.Storage.saveProducts === 'function' && products.length > 0) {
        window.Storage.saveProducts(products);
      }

      return products;
    } catch (error) {
      console.error('[ProductApi] Error al obtener productos del backend:', error);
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
  async getCategories() {
    try {
      const response = await this._get('/categories/');
      const rawCategories = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      const categories = rawCategories.map(c => window.Api?.normalizeCategory ? window.Api.normalizeCategory(c) : c);

      // Cachear categorías para uso transversal
      if (window.Storage && typeof window.Storage.setItem === 'function') {
        window.Storage.setItem('el_vecino_categories_cache', JSON.stringify(categories));
      }

      return categories;
    } catch (error) {
      console.error('[ProductApi] Error al obtener categorías del backend:', error);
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
      return rawCombos.map(pr => window.Api?.normalizePromotion ? window.Api.normalizePromotion(pr) : pr);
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
      return raw.map(pr => window.Api?.normalizePromotion ? window.Api.normalizePromotion(pr) : pr);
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
  async createReview(id, comment) {
    if (!id || !comment) return null;
    try {
      return await this._post(`/products/${id}/reviews/`, { comment });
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
