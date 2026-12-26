import { api } from '../../js/api.js';

function normalizeProduct(p) {
  if (!p) return null;
  const priceNum = Number(p.price) || 0;
  const priceUsd = p.price_usd ? Number(p.price_usd) : (priceNum ? Number((priceNum / 4200).toFixed(2)) : 0);

  const primaryCategory = (p.categories_detail && p.categories_detail.length > 0)
    ? { id: p.categories_detail[0].id, name: p.categories_detail[0].category_name }
    : (p.category_detail
      ? { id: p.category_detail.id, name: p.category_detail.category_name }
      : (p.category || { id: null, name: 'General' }));

  const subCategoriesDetail = Array.isArray(p.sub_categories_detail) ? p.sub_categories_detail : [];
  const subCategoriesIds = Array.isArray(p.sub_categories)
    ? p.sub_categories
    : subCategoriesDetail.map(s => s.id).filter(Boolean);
  const subCategoryNames = subCategoriesDetail
    .map(s => s.sub_category_name || s.name)
    .filter(Boolean);

  const mainImage = p.product_image
    || (p.images && p.images[0]?.image)
    || (p.color_images && p.color_images[0]?.color_image)
    || (p.angle_images && p.angle_images[0]?.image)
    || '';

  const features = Array.isArray(p.features)
    ? p.features.map(f => ({
        id: f.id || null,
        feature_name: f.feature_name || f.key || f.name || '',
        feature_value: f.feature_value || f.value || '',
        key: f.feature_name || f.key || f.name || '',
        value: f.feature_value || f.value || ''
      }))
    : [];

  return {
    id: p.id,
    sku: p.sku || p.barcode || p.model || (p.id ? `REF-${p.id}` : ''),
    barcode: p.barcode || p.sku || '',
    name: p.product_name || p.name || 'Sin nombre',
    product_name: p.product_name || p.name || 'Sin nombre',
    brand: p.brand || '',
    model: p.model || p.capacity || '',
    capacity: p.capacity || '',
    voltage: p.voltage || '110V',
    price: priceNum,
    price_cop: priceNum,
    price_usd: priceUsd,
    stock: p.stock !== undefined ? p.stock : 0,
    is_featured: Boolean(p.is_feature_product ?? p.is_featured),
    is_feature_product: Boolean(p.is_feature_product ?? p.is_featured),
    is_active: p.is_deleted !== undefined ? !p.is_deleted : (p.is_active !== undefined ? p.is_active : true),
    category: primaryCategory,
    category_id: (p.categories && p.categories[0]) || primaryCategory?.id || '',
    categories_detail: p.categories_detail || [],
    sub_categories: subCategoriesIds,
    sub_categories_detail: subCategoriesDetail,
    sub_category_id: subCategoriesIds[0] || '',
    subcategory: subCategoryNames.join(', '),
    description: p.description || '',
    product_image: mainImage,
    images: mainImage ? [{ image: mainImage }] : [],
    features,
    total_views: p.total_views || 0,
    ranking_score: p.ranking_score || 0,
    negative_reviews_count: p.negative_reviews_count || 0,
    has_complaints: Boolean(p.has_complaints)
  };
}

export const ProductService = {
  async list(filters = {}) {
    const queryParams = new URLSearchParams();
    if (filters.page) queryParams.set('page', String(filters.page));
    if (filters.page_size) queryParams.set('page_size', String(filters.page_size));
    if (filters.search) queryParams.set('search', filters.search);
    if (filters.category) queryParams.set('category', String(filters.category));
    if (filters.is_featured !== undefined) queryParams.set('is_feature_product', String(filters.is_featured));

    const queryString = queryParams.toString();
    const endpoint = queryString ? `/products/?${queryString}` : '/products/';
    const response = await api.get(endpoint);

    const rawList = response?.results || (Array.isArray(response) ? response : []);
    const results = rawList.map(normalizeProduct);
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

  /**
   * Obtiene TODOS los productos activos en 1 sola consulta ligera (/products/lookup/)
   * con caché de 60s y respaldo paginado automático. Evita demoras de 6–8s en combos/promociones.
   */
  _lookupCache: null,
  _lookupCacheAt: 0,

  async listAll(filters = {}) {
    const hasCustomFilters = Boolean(filters.search || filters.category || filters.is_featured !== undefined);
    const now = Date.now();
    if (!hasCustomFilters && this._lookupCache && (now - this._lookupCacheAt) < 60000) {
      return this._lookupCache;
    }

    if (!hasCustomFilters) {
      try {
        const lookupRes = await api.get('/products/lookup/');
        const rawList = lookupRes?.results || (Array.isArray(lookupRes) ? lookupRes : []);
        if (Array.isArray(rawList) && rawList.length > 0) {
          const results = rawList.map(normalizeProduct);
          const payload = {
            count: results.length,
            total_items: results.length,
            total_pages: 1,
            current_page: 1,
            page_size: results.length,
            next: null,
            previous: null,
            results
          };
          this._lookupCache = payload;
          this._lookupCacheAt = now;
          return payload;
        }
      } catch (err) {
        console.warn('[ProductService] Fallback a listado paginado:', err?.message || err);
      }
    }

    const pageSize = 60;
    const firstPage = await this.list({ ...filters, page: 1, page_size: pageSize });
    const allResults = [...(firstPage.results || [])];
    const totalPages = Number(firstPage.total_pages) || 1;

    if (totalPages > 1) {
      const pagePromises = [];
      for (let p = 2; p <= totalPages; p += 1) {
        pagePromises.push(
          this.list({ ...filters, page: p, page_size: pageSize }).catch(() => ({ results: [] }))
        );
      }
      const restPages = await Promise.all(pagePromises);
      restPages.forEach(pageData => {
        if (Array.isArray(pageData?.results)) {
          allResults.push(...pageData.results);
        }
      });
    }

    // Deduplicar por id por seguridad
    const seen = new Set();
    const uniqueResults = allResults.filter(item => {
      if (!item || item.id === undefined || item.id === null) return false;
      const key = String(item.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    const fallbackPayload = {
      count: uniqueResults.length,
      total_items: uniqueResults.length,
      total_pages: 1,
      current_page: 1,
      page_size: uniqueResults.length || pageSize,
      next: null,
      previous: null,
      results: uniqueResults
    };
    if (!hasCustomFilters) {
      this._lookupCache = fallbackPayload;
      this._lookupCacheAt = now;
    }
    return fallbackPayload;
  },

  async getById(id) {
    const data = await api.get(`/products/${id}/`);
    return normalizeProduct(data);
  },

  async save(data) {
    const payload = {
      product_name: data.name || data.product_name,
      sku: data.sku || data.barcode || '',
      barcode: data.barcode || data.sku || '',
      brand: data.brand || '',
      capacity: data.capacity || data.model || '',
      voltage: data.voltage || '110V',
      subcategory: data.subcategory || '',
      price: data.price !== undefined 
        ? Number(data.price) 
        : (data.price_usd ? Number(data.price_usd) * 4200 : 0),
      description: data.description || '',
      is_feature_product: Boolean(data.is_featured ?? data.is_feature_product),
      is_active: Boolean(data.is_active ?? true),
      stock: Number(data.stock ?? 10)
    };

    if (Array.isArray(data.sub_categories) && data.sub_categories.length > 0) {
      payload.sub_categories = data.sub_categories.map(id => parseInt(id, 10)).filter(Boolean);
    } else if (data.sub_category_id) {
      payload.sub_categories = [parseInt(data.sub_category_id, 10)];
    }

    let requestBody = payload;
    if (data.imageFile instanceof File) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (Array.isArray(value)) value.forEach(item => formData.append(key, String(item)));
        else if (value !== undefined && value !== null) formData.append(key, String(value));
      });
      formData.append('product_image', data.imageFile);
      requestBody = formData;
    }

    const savedProduct = data.id
      ? await api.patch(`/products/${data.id}/`, requestBody)
      : await api.post('/products/', requestBody);

    const productId = savedProduct?.id || data.id;

    // Sincronizar características técnicas en /api/product-features/
    if (productId) {
      if (Array.isArray(data.deleted_feature_ids)) {
        for (const featId of data.deleted_feature_ids) {
          await api.delete(`/product-features/${featId}/`);
        }
      }

      if (Array.isArray(data.features)) {
        for (const feat of data.features) {
          const feature_name = (feat.feature_name || feat.key || '').trim();
          const feature_value = (feat.feature_value || feat.value || '').trim();
          if (!feature_name) continue;

          if (feat.id) {
            await api.patch(`/product-features/${feat.id}/`, {
              product: productId,
              feature_name,
              feature_value
            });
          } else {
            await api.post('/product-features/', {
              product: productId,
              feature_name,
              feature_value
            });
          }
        }
      }
    }

    return savedProduct;
  },

  async toggleFeatured(id, currentStatus) {
    return await api.patch(`/products/${id}/`, {
      is_feature_product: !currentStatus
    });
  },

  async deactivate(id) {
    return await api.delete(`/products/${id}/`);
  },

  async activate(id) {
    return await api.patch(`/products/${id}/`, { is_active: true, is_deleted: false });
  },

  async delete(id) {
    return await api.delete(`/products/${id}/`);
  },

  async toggleActive(id, isActive) {
    if (!isActive) {
      return await api.delete(`/products/${id}/`);
    }
    return await api.patch(`/products/${id}/`, { is_active: true, is_deleted: false });
  }
};
