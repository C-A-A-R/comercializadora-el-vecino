/**
 * tiktok.api.js - Service gateway connecting the TikTok showcase module with api.js
 * Utiliza exclusivamente los servicios y métodos centralizados de window.Api (Frontend/js/api.js).
 */

const TiktokApi = {
  _getClient() {
    if (!window.Api) {
      throw new Error('window.Api no está disponible. Asegúrate de cargar js/api.js antes de tiktok.api.js.');
    }
    return window.Api;
  },

  /**
   * Normaliza un video delegando en Api.normalizeTikTokVideo
   */
  normalizeVideo(video) {
    return this._getClient().normalizeTikTokVideo(video);
  },

  /**
   * Obtiene el listado paginado de videos de TikTok almacenados en BD
   * mediante Api.get() + Api.extractPagination() + Api.normalizeTikTokVideo().
   */
  async getVideos({
    page = 1,
    page_size = 9,
    search = '',
    ordering = '-published_at,-id',
    username = ''
  } = {}) {
    try {
      const api = this._getClient();
      const params = {
        page: String(page || 1),
        page_size: String(page_size || 9)
      };
      if (search && search.trim()) params.search = search.trim();
      if (ordering && ordering.trim()) params.ordering = ordering.trim();
      if (username && username.trim()) params.username = username.trim();

      const response = await api.get('/tiktok/videos/', params);
      const paginated = api.extractPagination(response, page, page_size);
      return {
        ...paginated,
        results: paginated.results.map(item => api.normalizeTikTokVideo(item)).filter(Boolean)
      };
    } catch (error) {
      console.error('[TiktokApi] Error al obtener videos desde el backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene el listado simple de reels desde /api/tiktok/reels/ usando Api.get() y Api.extractResults().
   */
  async getReels(options = {}) {
    try {
      const api = this._getClient();
      const params = {};
      if (options.page) params.page = String(options.page);
      if (options.page_size) params.page_size = String(options.page_size);
      if (options.search) params.search = String(options.search).trim();
      if (options.ordering) params.ordering = String(options.ordering).trim();
      if (options.username) params.username = String(options.username).trim();

      const response = await api.get('/tiktok/reels/', params);
      const rawReels = api.extractResults(response);
      return rawReels.map(item => api.normalizeTikTokVideo(item)).filter(Boolean);
    } catch (error) {
      console.error('[TiktokApi] Error al obtener reels desde el backend:', error);
      throw error;
    }
  },

  /**
   * Obtiene un video por ID desde el backend usando Api.get().
   * Con verify=true, el backend valida en vivo contra TikTok y aplica borrado lógico (410) si dejó de existir.
   */
  async getVideoById(id, { verify = false } = {}) {
    if (!id) return null;
    try {
      const api = this._getClient();
      const params = verify ? { verify: 'true' } : {};
      const response = await api.get(`/tiktok/videos/${id}/`, params);
      const raw = response?.data || response;
      return raw ? api.normalizeTikTokVideo(raw) : null;
    } catch (error) {
      console.error(`[TiktokApi] Error al obtener el video #${id}:`, error);
      throw error;
    }
  },

  /**
   * Verifica la disponibilidad en TikTok de un video almacenado mediante Api.get()
   * (método seguro compatible con usuarios anónimos sin disparar 401).
   */
  async verifyVideo(id) {
    if (!id) return null;
    try {
      return await this._getClient().get(`/tiktok/videos/${id}/verify/`);
    } catch (error) {
      console.warn(`[TiktokApi] Error verificando disponibilidad del video #${id}:`, error?.message || error);
      throw error;
    }
  },

  /**
   * Notifica al backend mediante Api.post() que un video arrojó error o dejó de existir
   * en el frontend para aplicar su borrado lógico en la BD.
   */
  async reportUnavailable(identifier, { reason = 'reported_by_frontend', error_detail = '', verify = false } = {}) {
    if (identifier === null || identifier === undefined || identifier === '') {
      throw new Error('Se requiere un identificador de video para reportar indisponibilidad.');
    }

    const api = this._getClient();
    try {
      if (typeof identifier === 'number' || /^\d+$/.test(String(identifier))) {
        return await api.post(`/tiktok/videos/${identifier}/report-unavailable/`, {
          reason,
          error_detail,
          verify: Boolean(verify)
        });
      }

      const payload =
        typeof identifier === 'object'
          ? {
              ...identifier,
              reason: identifier.reason || reason,
              error_detail: identifier.error_detail || error_detail,
              verify: Boolean(identifier.verify ?? verify)
            }
          : (String(identifier).includes('tiktok.com')
              ? { video_url: String(identifier), reason, error_detail, verify: Boolean(verify) }
              : { video_id: String(identifier), reason, error_detail, verify: Boolean(verify) });

      return await api.post('/tiktok/videos/report-unavailable/', payload);
    } catch (error) {
      console.error('[TiktokApi] Error al reportar video no disponible:', error);
      throw error;
    }
  },

  /**
   * Dispara manualmente la sincronización incremental mediante Api.post().
   */
  async syncVideos({ full_sync = false, verify_deleted = false, max_videos = null } = {}) {
    try {
      const body = { full_sync: Boolean(full_sync), verify_deleted: Boolean(verify_deleted) };
      if (max_videos) body.max_videos = Number(max_videos);
      return await this._getClient().post('/tiktok/videos/sync/', body);
    } catch (error) {
      console.error('[TiktokApi] Error ejecutando sincronización de TikTok:', error);
      throw error;
    }
  },

  /**
   * Consulta el estado de sincronización automática cada 12h mediante Api.get().
   */
  async getSyncStatus(username = '') {
    try {
      const params = username ? { username } : {};
      return await this._getClient().get('/tiktok/videos/sync-status/', params);
    } catch (error) {
      console.error('[TiktokApi] Error consultando estado de sincronización:', error);
      throw error;
    }
  }
};

if (typeof window !== 'undefined') {
  window.TiktokApi = TiktokApi;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = TiktokApi;
}
