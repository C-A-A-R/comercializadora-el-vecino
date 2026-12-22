import { api } from '../../js/api.js';

function normalizeCombo(c) {
  if (!c) return null;
  const priceCop = Number(c.price || c.price_combo_cop) || 0;
  const priceUsd = c.fixed_price_usd !== undefined
    ? Number(c.fixed_price_usd)
    : (c.price_combo_usd !== undefined
      ? Number(c.price_combo_usd)
      : (priceCop ? Number((priceCop / 4200).toFixed(2)) : 0));

  const rawProducts = c.combo_products || c.items || [];
  const items = rawProducts.map(item => {
    const prod = item.product && typeof item.product === 'object' ? item.product : null;
    const prodId = prod ? prod.id : item.product;
    const prodName = prod ? (prod.name || prod.product_name) : (item.product_name || 'Producto');
    const prodPriceCop = Number(prod ? (prod.price || prod.price_cop) : item.product_price) || 0;
    const prodPriceUsd = prod?.price_usd !== undefined
      ? Number(prod.price_usd)
      : (prodPriceCop ? Number((prodPriceCop / 4200).toFixed(2)) : 0);

    return {
      product: {
        id: prodId,
        name: prodName,
        sku: prod?.sku || item.product?.sku || item.sku || `SKU-${prodId}`,
        price_cop: prodPriceCop,
        price_usd: prodPriceUsd,
        price: prodPriceCop || (prodPriceUsd * 4200)
      },
      quantity: Number(item.quantity) || 1
    };
  });

  return {
    id: c.id,
    name: c.name,
    sku: c.sku || `CMB-${String(c.id).padStart(2, '0')}`,
    description: c.description || '',
    price: priceCop || (priceUsd * 4200),
    price_combo_cop: priceCop || (priceUsd * 4200),
    price_combo_usd: priceUsd,
    fixed_price_usd: priceUsd,
    start_date: c.start_date,
    end_date: c.end_date,
    is_active: Boolean(c.is_active),
    image: c.image || c.image_url || null,
    image_url: c.image || c.image_url || '',
    items,
    original_total_price: Number(c.original_total_price) || 0,
    savings: Number(c.savings) || 0,
    savings_percentage: Number(c.savings_percentage) || 0
  };
}

export const ComboService = {
  async list(filters = {}) {
    const queryParams = new URLSearchParams();
    if (filters.page) queryParams.set('page', String(filters.page));
    if (filters.page_size) queryParams.set('page_size', String(filters.page_size));
    if (filters.search) queryParams.set('search', filters.search);

    const queryString = queryParams.toString();
    const endpoint = queryString ? `/promotions/combos/?${queryString}` : '/promotions/combos/';

    const response = await api.get(endpoint);
    const rawList = response?.results || (Array.isArray(response) ? response : []);
    let results = rawList.map(normalizeCombo);

    if (filters.tab === 'active') {
      results = results.filter(c => Boolean(c.is_active));
    } else if (filters.tab === 'paused') {
      results = results.filter(c => !c.is_active);
    }

    const totalItems = response?.total_items ?? response?.count ?? results.length;
    const pageSize = response?.page_size ?? filters.page_size ?? 12;
    const totalPages = response?.total_pages ?? Math.max(1, Math.ceil(totalItems / pageSize));
    const currentPage = response?.current_page ?? filters.page ?? 1;

    return {
      count: response?.total_items ?? response?.count ?? results.length,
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
    const data = await api.get(`/promotions/combos/${id}/`);
    return normalizeCombo(data);
  },

  async create(data) {
    const price = data.price !== undefined
      ? Number(data.price)
      : (data.price_combo_usd ? Number(data.price_combo_usd) * 4200 : 0);

    const payload = {
      name: data.name,
      description: data.description || '',
      price,
      start_date: data.start_date || new Date().toISOString(),
      end_date: data.end_date || null,
      items: data.items || []
    };

    let requestBody = payload;
    if (data.imageFile instanceof File) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (key === 'items') formData.append(key, JSON.stringify(value));
        else if (value !== undefined && value !== null) formData.append(key, String(value));
      });
      formData.append('image', data.imageFile);
      requestBody = formData;
    }

    const response = await api.post('/promotions/combos/', requestBody);
    return normalizeCombo(response);
  },

  async update(id, data) {
    const price = data.price !== undefined
      ? Number(data.price)
      : (data.price_combo_usd ? Number(data.price_combo_usd) * 4200 : 0);

    const payload = {
      name: data.name,
      description: data.description || '',
      price,
      price_combo_usd: data.price_combo_usd ? Number(data.price_combo_usd) : undefined,
      start_date: data.start_date,
      end_date: data.end_date,
      items: data.items || []
    };

    let requestBody = payload;
    if (data.imageFile instanceof File) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (key === 'items') formData.append(key, JSON.stringify(value));
        else if (value !== undefined && value !== null) formData.append(key, String(value));
      });
      formData.append('image', data.imageFile);
      requestBody = formData;
    }

    const response = await api.patch(`/promotions/combos/${id}/`, requestBody);
    return normalizeCombo(response);
  },

  async toggleActive(id, isActive) {
    if (!isActive) {
      return await api.delete(`/promotions/combos/${id}/`);
    }
    const futureDate = new Date(Date.now() + 30 * 86400000).toISOString();
    return await api.patch(`/promotions/combos/${id}/`, { end_date: futureDate });
  },

  async delete(id) {
    return await api.delete(`/promotions/combos/${id}/`);
  },

  async updateWhatsappTemplate(id, message) {
    return await api.patch(`/promotions/combos/${id}/`, { whatsapp_message: message });
  }
};
