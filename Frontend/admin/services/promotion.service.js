import { api } from '../../js/api.js';

function normalizePromotion(p) {
  if (!p) return null;
  const firstProd = p.promotion_products?.[0];

  const discType = p.discount_type || p.discounted_type || 'percentage';
  const discVal = Number(p.discount_value !== undefined ? p.discount_value : (p.discounted_value !== undefined ? p.discounted_value : 0)) || 0;

  const prodImage = (p.product && (p.product.images?.[0]?.image || p.product.product_image || p.product.image))
    || (firstProd && (firstProd.image || firstProd.product_image))
    || p.image
    || p.image_url
    || '';

  return {
    id: p.id,
    name: p.name,
    description: p.description || '',
    discount_type: discType,
    discounted_type: discType,
    discount_value: discVal,
    discounted_value: discVal,
    start_date: p.start_date,
    end_date: p.end_date,
    is_active: Boolean(p.is_active),
    whatsapp_message: p.whatsapp_message || null,
    image: p.image || prodImage,
    image_url: p.image || prodImage,
    product: firstProd ? {
      id: firstProd.product,
      name: firstProd.product_name || 'Producto en promoción',
      price: firstProd.product_price || 0,
      original_price: firstProd.original_price || firstProd.product_price || 0,
      price_usd: firstProd.original_price
        ? Number(firstProd.original_price)
        : (firstProd.product_price ? Number(firstProd.product_price) / 4200 : 0),
      image: prodImage
    } : (p.product ? {
      id: p.product.id || p.product_id,
      name: p.product.name || p.product_name || 'Producto en promoción',
      price: p.product.price_usd || p.product.price || 0,
      image: prodImage
    } : null)
  };
}

export const PromotionService = {
  async list(filters = {}) {
    const queryParams = new URLSearchParams();
    if (filters.page) queryParams.set('page', String(filters.page));
    if (filters.page_size) queryParams.set('page_size', String(filters.page_size));
    if (filters.search) queryParams.set('search', filters.search);

    const queryString = queryParams.toString();
    const endpoint = queryString
      ? `/promotions/discounted-promotions/?${queryString}`
      : '/promotions/discounted-promotions/';

    const response = await api.get(endpoint);
    const rawList = response?.results || (Array.isArray(response) ? response : []);
    let results = rawList.map(normalizePromotion);

    if (filters.status) {
      const now = new Date();
      results = results.filter(p => {
        const start = new Date(p.start_date);
        const end = new Date(p.end_date);
        if (filters.status === 'active') return p.is_active && now >= start && now <= end;
        if (filters.status === 'pending') return p.is_active && now < start;
        if (filters.status === 'expired') return !p.is_active || now > end;
        return true;
      });
    }

    const totalItems = filters.status ? results.length : (response?.total_items ?? response?.count ?? results.length);
    const pageSize = response?.page_size ?? filters.page_size ?? 12;
    const totalPages = filters.status ? 1 : (response?.total_pages ?? Math.max(1, Math.ceil(totalItems / pageSize)));
    const currentPage = filters.status ? 1 : (response?.current_page ?? filters.page ?? 1);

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

  async getById(id) {
    const data = await api.get(`/promotions/discounted-promotions/${id}/`);
    return normalizePromotion(data);
  },

  async create(data) {
    const payload = {
      name: data.name,
      description: data.description || '',
      discounted_type: data.discount_type || data.discounted_type || 'percentage',
      discounted_value: Number(data.discount_value !== undefined ? data.discount_value : data.discounted_value) || 0,
      start_date: data.start_date,
      end_date: data.end_date
    };

    if (data.product?.id || data.product_id) {
      payload.product_id = data.product?.id || data.product_id;
    }
    let requestBody = payload;
    if (data.imageFile instanceof File) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) formData.append(key, String(value));
      });
      formData.append('image', data.imageFile);
      requestBody = formData;
    }

    const response = await api.post('/promotions/discounted-promotions/', requestBody);
    return normalizePromotion(response);
  },

  async update(id, data) {
    const payload = {
      name: data.name,
      description: data.description || '',
      discounted_type: data.discount_type || data.discounted_type || 'percentage',
      discounted_value: Number(data.discount_value !== undefined ? data.discount_value : data.discounted_value) || 0,
      start_date: data.start_date,
      end_date: data.end_date
    };

    if (data.product?.id || data.product_id) {
      payload.product_id = data.product?.id || data.product_id;
    }
    let requestBody = payload;
    if (data.imageFile instanceof File) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) formData.append(key, String(value));
      });
      formData.append('image', data.imageFile);
      requestBody = formData;
    }

    const response = await api.patch(`/promotions/discounted-promotions/${id}/`, requestBody);
    return normalizePromotion(response);
  },

  async updateWhatsappTemplate(id, message) {
    return await api.patch(`/promotions/discounted-promotions/${id}/`, {
      whatsapp_message: message
    });
  },

  async toggleActive(id, isActive) {
    // No eliminar lógicamente al pausar: ajustar fechas de vigencia para conservar la promoción en la BD
    const nowMs = Date.now();
    let current = null;
    try {
      current = await api.get(`/promotions/discounted-promotions/${id}/`);
    } catch (_) {
      // Continuar con valores por defecto seguros
    }

    if (!isActive) {
      const endPast = new Date(nowMs - 60 * 1000).toISOString();
      const payload = { end_date: endPast };
      const startMs = current?.start_date ? new Date(current.start_date).getTime() : NaN;
      if (!Number.isFinite(startMs) || startMs > nowMs - 60 * 1000) {
        payload.start_date = new Date(nowMs - 2 * 60 * 1000).toISOString();
      }
      return await api.patch(`/promotions/discounted-promotions/${id}/`, payload);
    }

    const futureDate = new Date(nowMs + 30 * 86400000).toISOString();
    const payload = { end_date: futureDate };
    const startMs = current?.start_date ? new Date(current.start_date).getTime() : NaN;
    if (!Number.isFinite(startMs) || startMs > nowMs) {
      payload.start_date = new Date(nowMs - 60 * 1000).toISOString();
    }
    return await api.patch(`/promotions/discounted-promotions/${id}/`, payload);
  },

  async renewPromotion(id, days = 30, customEndDate = null) {
    const newStart = new Date(Date.now() - 60 * 1000).toISOString();
    const newEnd = customEndDate
      ? new Date(customEndDate).toISOString()
      : new Date(Date.now() + days * 86400000).toISOString();

    return await api.patch(`/promotions/discounted-promotions/${id}/`, {
      start_date: newStart,
      end_date: newEnd,
      is_active: true
    });
  },

  async delete(id) {
    return await api.delete(`/promotions/discounted-promotions/${id}/`);
  }
};
