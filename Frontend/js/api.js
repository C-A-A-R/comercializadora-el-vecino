/**
 * api.js - Centralized HTTP client with automatic JWT Bearer injection,
 * error handling, and direct connection to the Django REST API backend.
 * Compatible con módulos ES (new Api() / import) y llamadas globales/estáticas previas.
 */

export class Api {
  get baseUrl() {
    return window.CONFIG?.API_BASE_URL || 'https://api.comercializadoraelvecino.com/api';
  }

  getToken() {
    if (window.Storage && typeof window.Storage.getToken === 'function') {
      const storageToken = window.Storage.getToken();
      if (storageToken) return storageToken;
    }

    return localStorage.getItem('ev_admin_token')
      || sessionStorage.getItem('ev_admin_token')
      || localStorage.getItem('auth_token')
      || localStorage.getItem('el_vecino_jwt_token')
      || null;
  }

  setToken(token) {
    if (window.Storage && typeof window.Storage.setToken === 'function') {
      return window.Storage.setToken(token);
    }
    localStorage.setItem('el_vecino_jwt_token', token);
  }

  removeToken() {
    if (window.Storage && typeof window.Storage.removeToken === 'function') {
      return window.Storage.removeToken();
    }
    localStorage.removeItem('el_vecino_jwt_token');
  }

  getHeaders(customHeaders = {}, endpoint = '') {
    const headers = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...customHeaders
    };

    const isAuthEndpoint =
      typeof endpoint === 'string' &&
      (endpoint.includes('/auth/login') || endpoint.includes('/auth/register'));
    const token = this.getToken();
    if (token && !isAuthEndpoint) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    return headers;
  }

  buildUrl(endpoint) {
    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      return endpoint;
    }
    const base = this.baseUrl.replace(/\/+$/, '');
    const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;

    const [pathname, search] = path.split('?');
    let normalizedPath = pathname;
    if (!normalizedPath.endsWith('/') && !normalizedPath.includes('.')) {
      normalizedPath += '/';
    }
    return `${base}${normalizedPath}${search ? `?${search}` : ''}`;
  }

  _createAbortContext(timeoutMs = 0, externalSignal = null) {
    const controller = new AbortController();
    let timeoutId = null;
    let timedOut = false;

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
      }
    }

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timeoutId = setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, timeoutMs);
    }

    return {
      signal: controller.signal,
      isTimedOut: () => timedOut,
      cleanup: () => {
        if (timeoutId) clearTimeout(timeoutId);
        if (externalSignal) {
          externalSignal.removeEventListener('abort', onExternalAbort);
        }
      }
    };
  }

  async _fetchResponse(endpoint, options = {}) {
    const url = this.buildUrl(endpoint);
    const {
      timeoutMs = 0,
      signal: externalSignal = null,
      ...fetchOptions
    } = options;
    const headers = this.getHeaders(fetchOptions.headers, endpoint);

    if (fetchOptions.body instanceof FormData) {
      delete headers['Content-Type'];
    }

    const abortCtx = this._createAbortContext(timeoutMs, externalSignal);
    const config = {
      ...fetchOptions,
      headers,
      signal: abortCtx.signal
    };

    try {
      const response = await fetch(url, config);

      if (response.status === 401) {
        const errorData = await response.json().catch(() => ({
          message: 'Credenciales inválidas o sesión expirada.'
        }));
        if (!endpoint.includes('/auth/login')) {
          console.warn('[Api] Sesión expirada o no autorizada (401).');
          this.removeToken();
          ['ev_admin_token', 'ev_admin_user', 'auth_token', 'user_info', 'el_vecino_jwt_token', 'el_vecino_user'].forEach(key => {
            localStorage.removeItem(key);
            sessionStorage.removeItem(key);
          });
          window.dispatchEvent(new CustomEvent('auth:unauthorized', { detail: { url } }));

          if (window.location.pathname.includes('/admin/')) {
            const hasManagerDevice = Boolean(
              localStorage.getItem('ev_manager_device_token') ||
              sessionStorage.getItem('ev_manager_device_token')
            );
            const targetUrl = hasManagerDevice
              ? window.location.pathname.replace(/\/admin\/.*$/, '/acceso-gerencia-ev26/?redirect=admin&error=session_expired')
              : window.location.pathname.replace(/\/admin\/.*$/, '/index.html');
            window.location.replace(targetUrl);
          }
        }
        const err = new Error(errorData.message || 'Credenciales inválidas o sesión expirada.');
        err.isAuthError = true;
        err.status = 401;
        throw err;
      }

      if (response.status === 403) {
        const errorData = await response.json().catch(() => ({
          message: 'No tienes permisos para realizar esta acción.'
        }));
        window.dispatchEvent(new CustomEvent('auth:forbidden', { detail: { url } }));
        const err = new Error(errorData.message || 'No tienes permisos para realizar esta acción.');
        err.isForbidden = true;
        err.status = 403;
        err.data = errorData;
        throw err;
      }

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({
          message: response.statusText
        }));
        let errorMessage = errorData.detail || errorData.message || errorData.error || '';
        if (!errorMessage && errorData && typeof errorData === 'object') {
          const fieldMsgs = Object.entries(errorData)
            .map(([, val]) => (Array.isArray(val) ? val.join(' ') : (typeof val === 'string' ? val : '')))
            .filter(Boolean);
          if (fieldMsgs.length > 0) {
            errorMessage = fieldMsgs.join(' | ');
          }
        }
        const err = new Error(errorMessage || `Error del servidor: ${response.status}`);
        err.status = response.status;
        err.data = errorData;
        throw err;
      }

      return { response, abortCtx };
    } catch (networkError) {
      abortCtx.cleanup();
      if (networkError.isAuthError || networkError.isForbidden || networkError.status) {
        throw networkError;
      }
      if (abortCtx.isTimedOut()) {
        const err = new Error(`La solicitud superó el tiempo máximo de espera (${Math.round(timeoutMs / 1000)}s).`);
        err.isTimeout = true;
        err.timeoutMs = timeoutMs;
        throw err;
      }
      if (networkError.name === 'AbortError' || externalSignal?.aborted) {
        const err = new Error('Solicitud cancelada.');
        err.isAborted = true;
        throw err;
      }
      console.error(`[Api] Error de conexión con el backend ("${url}"):`, networkError.message);
      throw networkError;
    }
  }

  async request(endpoint, options = {}) {
    const { response, abortCtx } = await this._fetchResponse(endpoint, options);
    try {
      if (response.status === 204) {
        return { success: true };
      }
      return await response.json();
    } finally {
      abortCtx.cleanup();
    }
  }

  async downloadBlob(endpoint, options = {}) {
    const {
      timeoutMs = 10 * 60 * 1000,
      onProgress = null,
      headers = {},
      ...restOptions
    } = options;

    const { response, abortCtx } = await this._fetchResponse(endpoint, {
      method: 'GET',
      timeoutMs,
      headers: { Accept: '*/*', ...headers },
      ...restOptions
    });

    try {
      const contentType = response.headers.get('Content-Type') || 'application/octet-stream';
      const contentDisposition = response.headers.get('Content-Disposition') || '';
      const rawLength = response.headers.get('Content-Length');
      const totalBytes = rawLength ? parseInt(rawLength, 10) : 0;

      let blob;
      if (response.body && typeof response.body.getReader === 'function' && typeof onProgress === 'function') {
        const reader = response.body.getReader();
        const chunks = [];
        let receivedBytes = 0;

        onProgress({ phase: 'downloading', receivedBytes: 0, totalBytes: totalBytes || null });
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            receivedBytes += value.byteLength;
            onProgress({ phase: 'downloading', receivedBytes, totalBytes: totalBytes || null });
          }
        }
        blob = new Blob(chunks, { type: contentType });
      } else {
        if (typeof onProgress === 'function') {
          onProgress({ phase: 'downloading', receivedBytes: 0, totalBytes: totalBytes || null });
        }
        blob = await response.blob();
      }

      return { blob, contentDisposition, contentType };
    } catch (readErr) {
      if (abortCtx.isTimedOut()) {
        const err = new Error(`La descarga superó el tiempo máximo de espera (${Math.round(timeoutMs / 1000)}s).`);
        err.isTimeout = true;
        err.timeoutMs = timeoutMs;
        throw err;
      }
      if (readErr?.name === 'AbortError' || options.signal?.aborted) {
        const err = new Error('Descarga cancelada.');
        err.isAborted = true;
        throw err;
      }
      throw readErr;
    } finally {
      abortCtx.cleanup();
    }
  }

  async get(endpoint, params = {}, options = {}) {
    let url = endpoint;
    if (params && Object.keys(params).length > 0) {
      const query = new URLSearchParams(params).toString();
      url += (url.includes('?') ? '&' : '?') + query;
    }
    return this.request(url, { ...options, method: 'GET' });
  }

  async post(endpoint, body = {}, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body)
    });
  }

  async put(endpoint, body = {}, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PUT',
      body: JSON.stringify(body)
    });
  }

  async patch(endpoint, body = {}, options = {}) {
    return this.request(endpoint, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body)
    });
  }

  async delete(endpoint, options = {}) {
    return this.request(endpoint, { ...options, method: 'DELETE' });
  }

  extractResults(response) {
    if (!response) return [];
    if (Array.isArray(response)) return response;
    if (Array.isArray(response.results)) return response.results;
    if (Array.isArray(response.data)) return response.data;
    if (response.data && Array.isArray(response.data.results)) return response.data.results;
    return [];
  }

  extractPagination(response, fallbackPage = 1, fallbackPageSize = 12) {
    const results = this.extractResults(response);
    return {
      total_items: Number(response?.total_items ?? response?.count ?? results.length),
      total_pages: Math.max(1, Number(response?.total_pages ?? 1)),
      current_page: Number(response?.current_page ?? fallbackPage),
      page_size: Number(response?.page_size ?? fallbackPageSize),
      next: response?.next || null,
      previous: response?.previous || null,
      results
    };
  }

  normalizeProduct(p) {
    if (!p) return null;
    const baseMedia = (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
      ? (window.CONFIG?.API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '')
      : 'https://comercializadoraelvecino.com';
    let img = p.product_image || p.image || '';
    if (img && img.startsWith('/media/')) {
      img = `${baseMedia}${img}`;
    }
    if (!img && Array.isArray(p.color_images) && p.color_images.length && p.color_images[0].color_image) {
      const cImg = p.color_images[0].color_image;
      img = cImg.startsWith('/media/') ? `${baseMedia}${cImg}` : cImg;
    }
    if (!img && Array.isArray(p.angle_images) && p.angle_images.length) {
      const aImg = p.angle_images[0].image || p.angle_images[0].angle_image || '';
      if (aImg) {
        img = aImg.startsWith('/media/') ? `${baseMedia}${aImg}` : aImg;
      }
    }
    if (!img) {
      img = '';
    }

    const priceNum = typeof p.price === 'string' ? parseFloat(p.price) : (Number(p.price) || 0);
    const origPriceNum = p.original_price
      ? (typeof p.original_price === 'string' ? parseFloat(p.original_price) : Number(p.original_price))
      : (p.originalPrice ? Number(p.originalPrice) : null);

    let specs = Array.isArray(p.specs) ? p.specs : [];
    if (!specs.length && Array.isArray(p.features)) {
      specs = p.features.map(f => `${f.feature_name}: ${f.feature_value}`);
    }

    const firstCat = Array.isArray(p.categories_detail) && p.categories_detail.length ? p.categories_detail[0] : null;
    const catName = firstCat?.category_name || p.categoryName || p.category || 'General';
    const catId = firstCat?.id || (Array.isArray(p.categories) && p.categories[0]) || p.category || '';

    const firstSubCat = Array.isArray(p.sub_categories_detail) && p.sub_categories_detail.length ? p.sub_categories_detail[0] : null;
    const subCategoryName = firstSubCat?.sub_category_name || p.subcategory || '';
    const subCategoryId = firstSubCat?.id || (Array.isArray(p.sub_categories) && p.sub_categories[0]) || p.sub_category || '';

    return {
      ...p,
      id: p.id,
      name: p.product_name || p.name || 'Producto sin nombre',
      product_name: p.product_name || p.name,
      price: priceNum,
      originalPrice: origPriceNum,
      image: img,
      product_image: img,
      icon: p.icon || 'inventory_2',
      category: catId,
      categoryName: catName,
      categories_detail: p.categories_detail || (firstCat ? [firstCat] : []),
      subcategory: subCategoryName,
      sub_category: subCategoryId,
      sub_categories: p.sub_categories || [],
      sub_categories_detail: p.sub_categories_detail || (firstSubCat ? [firstSubCat] : []),
      brand: p.brand || '',
      capacity: p.capacity || '',
      voltage: p.voltage || '',
      height_cm: p.height_cm,
      width_cm: p.width_cm,
      depth_cm: p.depth_cm,
      security: p.security || '',
      weight: p.weight,
      weight_type: p.weight_type || '',
      specs,
      features: p.features || [],
      color_images: p.color_images || [],
      angle_images: p.angle_images || [],
      badge: p.badge || (p.is_feature_product ? 'LÍNEA DESTACADA' : ''),
      featured: Boolean(p.is_feature_product ?? p.featured),
      is_feature_product: Boolean(p.is_feature_product ?? p.featured),
      inStock: p.inStock ?? true,
      clicks: p.total_views ?? p.clicks ?? 0,
      total_views: p.total_views ?? p.clicks ?? 0,
      description: p.description || p.summary || '',
      summary: p.summary || p.description || '',
      warranty: p.warranty || ''
    };
  }

  normalizeCategory(c) {
    if (!c) return null;
    const baseMedia = (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
      ? (window.CONFIG?.API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '')
      : 'https://comercializadoraelvecino.com';
    let img = c.category_image || c.image || '';
    if (img && img.startsWith('/media/')) {
      img = `${baseMedia}${img}`;
    }
    if (!img) {
      img = '';
    }

    return {
      ...c,
      id: c.id,
      name: c.category_name || c.name || 'Categoría',
      category_name: c.category_name || c.name,
      slug: c.id ? String(c.id) : (c.slug || ''),
      description: c.description || '',
      image: img,
      category_image: img,
      icon: c.icon || 'inventory_2',
      count: c.count || c.products_count || ''
    };
  }

  normalizePromotion(pr) {
    if (!pr) return null;
    const isUsableImageUrl = (url) => {
      if (typeof url !== 'string' || !url.trim()) return false;
      const lower = url.split('?')[0].toLowerCase();
      if (/\.(pdf|doc|docx|xls|xlsx|ppt|pptx|txt|zip|rar)$/i.test(lower)) return false;
      return true;
    };
    const baseMedia = (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
      ? (window.CONFIG?.API_BASE_URL || 'http://localhost:8000/api').replace(/\/api\/?$/, '')
      : 'https://comercializadoraelvecino.com';
    let img = pr.image || '';
    if (img && img.startsWith('/media/')) {
      img = `${baseMedia}${img}`;
    }

    const isDiscount = Boolean(pr.discounted_type || pr.discount_type || Array.isArray(pr.promotion_products));

    if (isDiscount) {
      const promoProducts = Array.isArray(pr.promotion_products) ? pr.promotion_products : [];
      const firstProd = promoProducts.length > 0 ? promoProducts[0] : null;

      let prodImg = firstProd?.product_image || '';
      if (prodImg && prodImg.startsWith('/media/')) prodImg = `${baseMedia}${prodImg}`;

      if (!isUsableImageUrl(img)) {
        img = prodImg || '';
      }
      if (!img) {
        img = '';
      }

      const originalPrice = firstProd ? Number(firstProd.original_price) : 0;
      const promotionalPrice = firstProd ? Number(firstProd.promotional_price) : 0;
      const saving = originalPrice > promotionalPrice ? (originalPrice - promotionalPrice) : 0;

      let badgeText = 'REBAJA';
      const discountType = pr.discounted_type || pr.discount_type;
      const discountValue = pr.discounted_value ?? pr.discount_value;
      if (discountType === 'percentage') {
        badgeText = `${parseFloat(discountValue) || 0}% DESCUENTO`;
      } else if (discountType === 'fixed') {
        badgeText = 'DESCUENTO DIRECTO';
      }

      const items = promoProducts.map(pp => {
        let ppImg = pp.product_image || '';
        if (ppImg && ppImg.startsWith('/media/')) ppImg = `${baseMedia}${ppImg}`;
        return {
          id: pp.product,
          name: pp.product_name || 'Producto con Rebaja',
          price: pp.promotional_price || 0,
          originalPrice: pp.original_price || 0,
          quantity: 1,
          image: ppImg || img || '',
          icon: 'local_offer'
        };
      });

      return {
        ...pr,
        id: `discount-${pr.id}`,
        rawId: pr.id,
        type: 'discount',
        isCombo: false,
        title: pr.name || pr.title || 'Rebaja Especial',
        name: pr.name || 'Rebaja Especial',
        productName: firstProd?.product_name || pr.name || pr.title || 'Producto en promoción',
        description: pr.description || '',
        tagline: pr.description || '',
        promoPrice: promotionalPrice,
        price: promotionalPrice,
        originalPrice,
        saving,
        items,
        badge: badgeText,
        badgeColor: 'neon-cyan',
        stockNote: 'REBAJA APLICADA EN BODEGA',
        image: img,
        icon: pr.icon || 'percent'
      };
    }

    const items = Array.isArray(pr.combo_products)
      ? pr.combo_products.map(cp => {
          let cpImg = cp.product_image || '';
          if (cpImg && cpImg.startsWith('/media/')) cpImg = `${baseMedia}${cpImg}`;
          return {
            id: cp.product,
            name: cp.product_name || 'Equipo del Combo',
            price: cp.product_price || 0,
            quantity: cp.quantity || 1,
            image: cpImg || '',
            icon: 'package_2'
          };
        })
      : (Array.isArray(pr.items) ? pr.items : []);

    if (!isUsableImageUrl(img)) {
      const itemWithImg = items.find(i => isUsableImageUrl(i.image));
      img = itemWithImg ? itemWithImg.image : '';
    }

    items.forEach(i => {
      if (!isUsableImageUrl(i.image)) i.image = isUsableImageUrl(img) ? img : '';
    });

    const promoPrice = typeof pr.price === 'string'
      ? parseFloat(pr.price)
      : (Number(pr.promoPrice || pr.price) || 0);
    const origPrice = pr.original_total_price
      ? parseFloat(pr.original_total_price)
      : (pr.originalPrice ? parseFloat(pr.originalPrice) : 0);
    const saving = pr.savings
      ? parseFloat(pr.savings)
      : (pr.saving ? parseFloat(pr.saving) : Math.max(0, origPrice - promoPrice));

    return {
      ...pr,
      id: `combo-${pr.id}`,
      rawId: pr.id,
      type: 'combo',
      isCombo: true,
      title: pr.name || pr.title || 'Combo Promocional',
      name: pr.name || pr.title || 'Combo Promocional',
      description: pr.description || '',
      promoPrice,
      price: promoPrice,
      originalPrice: origPrice,
      saving,
      items,
      badge: pr.badge || (pr.savings_percentage ? `${pr.savings_percentage}% AHORRO` : 'COMBO ESTRELLA'),
      badgeColor: pr.badgeColor || 'neon-magenta',
      tagline: pr.description || '',
      stockNote: pr.stockNote || 'STOCK DISPONIBLE EN BODEGA',
      image: img,
      icon: pr.icon || 'auto_awesome'
    };
  }

  normalizeTikTokVideo(v) {
    if (!v) return null;

    const videoId = String(v.video_id || v.id || '').trim();
    const rawTitle = String(v.title || '').trim();
    const description = String(v.description || '').trim();
    const isFallbackTitle = !rawTitle || /^Video TikTok \d+$/i.test(rawTitle);
    const displayTitle = !isFallbackTitle
      ? rawTitle
      : (description || 'Demostración en Video • EL VECINO');

    const accountUsername = String(v.account_username || 'elvecinocom011').replace(/^@/, '');
    const authorHandle = v.author_handle || v.author || `@${accountUsername}`;
    const authorName =
      v.author_name && v.author_name.toLowerCase() !== accountUsername.toLowerCase()
        ? v.author_name
        : 'Comercializadora EL VECINO';

    const videoUrl =
      v.video_url ||
      (videoId ? `https://www.tiktok.com/@${accountUsername}/video/${videoId}` : 'https://www.tiktok.com/@elvecinocom011');
    const embedUrl =
      v.embed_url ||
      (videoId ? `https://www.tiktok.com/embed/v2/${videoId}` : '');
    const playerUrl = videoId
      ? `https://www.tiktok.com/player/v1/${videoId}?autoplay=1&music_info=1&description=1`
      : embedUrl;

    return {
      ...v,
      id: v.id,
      video_id: videoId,
      account_username: accountUsername,
      author: authorHandle,
      author_handle: authorHandle,
      author_name: authorName,
      author_avatar_url: v.author_avatar_url || '',
      title: displayTitle,
      raw_title: rawTitle,
      description,
      video_url: videoUrl,
      embed_url: embedUrl,
      player_url: playerUrl,
      thumbnail: v.thumbnail_url || v.thumbnail || '',
      thumbnail_url: v.thumbnail_url || v.thumbnail || '',
      dynamic_cover_url: v.dynamic_cover_url || '',
      duration: Number(v.duration || 0),
      views: Number(v.views_count ?? v.views ?? 0),
      views_count: Number(v.views_count ?? v.views ?? 0),
      likes: Number(v.likes_count ?? v.likes ?? 0),
      likes_count: Number(v.likes_count ?? v.likes ?? 0),
      comments: Number(v.comments_count ?? v.comments ?? 0),
      comments_count: Number(v.comments_count ?? v.comments ?? 0),
      shares: Number(v.shares_count ?? v.shares ?? 0),
      shares_count: Number(v.shares_count ?? v.shares ?? 0),
      saves_count: Number(v.saves_count ?? 0),
      is_pinned: Boolean(v.is_pinned),
      published_at: v.published_at || null,
      scraped_at: v.scraped_at || null
    };
  }

  // --- Alias estáticos para compatibilidad directa con código viejo: Api.get(...), Api.normalizeProduct(...), etc. ---
  static _sharedInstance = null;
  static get instance() {
    if (!Api._sharedInstance) {
      Api._sharedInstance = new Api();
    }
    return Api._sharedInstance;
  }

  static getToken() { return Api.instance.getToken(); }
  static setToken(t) { return Api.instance.setToken(t); }
  static removeToken() { return Api.instance.removeToken(); }
  static getHeaders(h, ep) { return Api.instance.getHeaders(h, ep); }
  static buildUrl(ep) { return Api.instance.buildUrl(ep); }
  static request(ep, opt) { return Api.instance.request(ep, opt); }
  static get(ep, params, opt) { return Api.instance.get(ep, params, opt); }
  static post(ep, body, opt) { return Api.instance.post(ep, body, opt); }
  static put(ep, body, opt) { return Api.instance.put(ep, body, opt); }
  static patch(ep, body, opt) { return Api.instance.patch(ep, body, opt); }
  static delete(ep, opt) { return Api.instance.delete(ep, opt); }
  static extractResults(res) { return Api.instance.extractResults(res); }
  static extractPagination(res, p, s) { return Api.instance.extractPagination(res, p, s); }
  static normalizeProduct(p) { return Api.instance.normalizeProduct(p); }
  static normalizeCategory(c) { return Api.instance.normalizeCategory(c); }
  static normalizePromotion(pr) { return Api.instance.normalizePromotion(pr); }
  static normalizeTikTokVideo(v) { return Api.instance.normalizeTikTokVideo(v); }
}

export const api = Api.instance;
export default Api;

if (typeof window !== 'undefined') {
  window.Api = Api;
  window.api = api;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = Api;
}