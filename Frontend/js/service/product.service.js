/**
 * product.service.js - Business service for product inventory and catalog operations
 * Conexión exclusiva a los endpoints del Backend Django.
 */

const ProductService = {
  async getAll(filters = {}) {
    if (window.ProductApi && typeof window.ProductApi.getProducts === 'function') {
      return await window.ProductApi.getProducts(filters);
    }
    const params = {};
    if (filters.category && filters.category !== 'all' && filters.category !== 'todas') {
      params.category = filters.category;
    }
    if (filters.search) {
      params.search = filters.search;
    }
    if (filters.featuredOnly || filters.is_feature_product) {
      params.is_feature_product = true;
    }
    if (filters.ordering) {
      params.ordering = filters.ordering;
    }

    const response = await window.Api.get('/products/', params);
    const rawProducts = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
    return rawProducts.map(p => window.Api?.normalizeProduct ? window.Api.normalizeProduct(p) : p);
  },

  async getById(id) {
    if (window.ProductApi && typeof window.ProductApi.getProductById === 'function') {
      return await window.ProductApi.getProductById(id);
    }
    const response = await window.Api.get(`/products/${id}/`);
    const raw = response?.data || response;
    return raw ? (window.Api?.normalizeProduct ? window.Api.normalizeProduct(raw) : raw) : null;
  },

  async getFeatured() {
    if (window.ProductApi && typeof window.ProductApi.getFeatured === 'function') {
      return await window.ProductApi.getFeatured();
    }
    try {
      const response = await window.Api.get('/featured-products/');
      const raw = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      if (Array.isArray(raw) && raw.length > 0) {
        return raw.map(p => window.Api?.normalizeProduct ? window.Api.normalizeProduct(p) : p);
      }
    } catch (e) {
      console.warn('[ProductService] Fallback a /products/?is_feature_product=true:', e);
    }
    return this.getAll({ featuredOnly: true });
  },

  async getCategories() {
    if (window.ProductApi && typeof window.ProductApi.getCategories === 'function') {
      return await window.ProductApi.getCategories();
    }
    const response = await window.Api.get('/categories/');
    const raw = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
    return raw.map(c => window.Api?.normalizeCategory ? window.Api.normalizeCategory(c) : c);
  },

  async create(productData) {
    const response = await window.Api.post('/products/', productData);
    const created = response.data || response;
    window.dispatchEvent(new CustomEvent('catalog:changed', { detail: { action: 'create', product: created } }));
    return created;
  },

  async update(id, productData) {
    const response = await window.Api.put(`/products/${id}/`, productData);
    const updated = response.data || response;
    window.dispatchEvent(new CustomEvent('catalog:changed', { detail: { action: 'update', product: updated } }));
    return updated;
  },

  async delete(id) {
    const response = await window.Api.delete(`/products/${id}/`);
    window.dispatchEvent(new CustomEvent('catalog:changed', { detail: { action: 'delete', id } }));
    return response;
  }
};

if (typeof window !== 'undefined') {
  window.ProductService = ProductService;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ProductService;
}
