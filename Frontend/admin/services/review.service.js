import { api } from '../../js/api.js';

export const ReviewService = {
  async list(filters = {}) {
    const queryParams = new URLSearchParams();
    if (filters.page) queryParams.set('page', String(filters.page));
    if (filters.page_size) queryParams.set('page_size', String(filters.page_size));
    if (filters.search) queryParams.set('search', filters.search);
    if (filters.product) queryParams.set('product', String(filters.product));
    if (filters.sentiment_label) queryParams.set('sentiment_label', filters.sentiment_label);

    const queryString = queryParams.toString();
    const endpoint = queryString ? `/product-reviews/?${queryString}` : '/product-reviews/';
    const response = await api.get(endpoint);

    const results = response?.results || (Array.isArray(response) ? response : []);
    const totalItems = response?.total_items ?? response?.count ?? results.length;
    const pageSize = response?.page_size ?? filters.page_size ?? 12;
    const totalPages = response?.total_pages ?? Math.max(1, Math.ceil(totalItems / pageSize));
    const currentPage = response?.current_page ?? filters.page ?? 1;

    return {
      count: totalItems,
      total_items: totalItems,
      total_pages: totalPages,
      current_page: currentPage,
      page_size: pageSize,
      next: response?.next || null,
      previous: response?.previous || null,
      results
    };
  },

  async toggleVisibility(id, isVisible) {
    const status = isVisible ? 'approved' : 'hidden';
    return await api.patch(`/product-reviews/${id}/`, { is_visible: isVisible, status });
  },

  async toggleComplaint(id, isComplaint) {
    const payload = { is_complaint: isComplaint };
    if (isComplaint) {
      payload.is_visible = false;
      payload.status = 'hidden';
    }
    return await api.patch(`/product-reviews/${id}/`, payload);
  },

  async toggleFeatured(id, isFeatured) {
    return await api.patch(`/product-reviews/${id}/`, { is_featured: isFeatured });
  },

  async updateStatus(id, status) {
    return await api.patch(`/product-reviews/${id}/`, { status });
  },

  async delete(id) {
    return await api.delete(`/product-reviews/${id}/`);
  }
};
