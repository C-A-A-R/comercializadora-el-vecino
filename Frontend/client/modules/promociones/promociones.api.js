/**
 * promociones.api.js - Service gateway connecting the promotions module with api.js
 * Conexión exclusiva a los endpoints del Backend Django REST Framework (/api/promotions/combos/)
 */

const PromocionesApi = {
  /**
   * Fetches active promotional campaigns and combos from Django backend
   */
  async getPromociones() {
    try {
      const response = await window.Api.get('/promotions/combos/');
      const rawPromos = window.Api?.extractResults ? window.Api.extractResults(response) : (response?.results || response?.data || response || []);
      return rawPromos.map(p => window.Api?.normalizePromotion ? window.Api.normalizePromotion(p) : p);
    } catch (error) {
      console.error('[PromocionesApi] Error fetching promotions from backend:', error);
      throw error;
    }
  },

  /**
   * Fetches single promotion details from Django backend
   */
  async getPromocionById(id) {
    try {
      const response = await window.Api.get(`/promotions/combos/${id}/`);
      const rawData = response?.data || response;
      return window.Api?.normalizePromotion ? window.Api.normalizePromotion(rawData) : rawData;
    } catch (error) {
      console.error(`[PromocionesApi] Error fetching promotion #${id} from backend:`, error);
      throw error;
    }
  }
};

if (typeof window !== 'undefined') {
  window.PromocionesApi = PromocionesApi;
}
