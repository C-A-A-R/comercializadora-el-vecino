import { api } from '../../js/api.js';

function normalizeCategory(c) {
  if (!c) return null;
  const name = c.category_name || c.name || '';
  const slug = c.slug || name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, '-').replace(/[^\w-]+/g, '');

  const subCategories = Array.isArray(c.sub_categories) ? c.sub_categories : [];
  let tags = [];
  if (subCategories.length > 0) {
    tags = subCategories.map(s => s.sub_category_name || s.name).filter(Boolean);
  } else if (Array.isArray(c.tags)) {
    tags = c.tags;
  } else if (typeof c.tags === 'string' && c.tags.trim()) {
    tags = c.tags.split(',').map(t => t.trim()).filter(Boolean);
  } else if (c.product_types && Array.isArray(c.product_types)) {
    tags = c.product_types.map(t => t.name || t);
  }

  return {
    id: c.id,
    name,
    category_name: name,
    slug,
    description: c.description || '',
    tags,
    sub_categories: subCategories,
    products_count: Number(c.products_count) || 0,
    category_image: c.category_image || null,
    created_at: c.created_at || '',
    is_active: c.is_active !== undefined ? Boolean(c.is_active) : (c.is_deleted !== undefined ? !c.is_deleted : true)
  };
}

export const CategoryService = {
  async listCategories(filters = {}) {
    const queryParams = new URLSearchParams();
    if (filters.page) queryParams.set('page', String(filters.page));
    if (filters.page_size) queryParams.set('page_size', String(filters.page_size));
    if (filters.search) queryParams.set('search', filters.search);
    const queryString = queryParams.toString();
    const endpoint = queryString ? `/categories/?${queryString}` : '/categories/';

    const response = await api.get(endpoint);
    const rawResults = response?.results || (Array.isArray(response) ? response : []);
    const results = rawResults.map(normalizeCategory);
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

  async listAllCategories() {
    let all = [];
    let page = 1;
    let totalPages = 1;
    do {
      const res = await this.listCategories({ page, page_size: 60 });
      all = all.concat(res.results || []);
      totalPages = res.total_pages || 1;
      page += 1;
    } while (page <= totalPages);
    return all;
  },

  async listSubCategories(categoryId = null) {
    let all = [];
    let page = 1;
    let totalPages = 1;
    do {
      const queryParams = new URLSearchParams({
        page: String(page),
        page_size: '60'
      });
      if (categoryId) queryParams.set('category', String(categoryId));
      const response = await api.get(`/subcategories/?${queryParams.toString()}`);
      const results = response?.results || (Array.isArray(response) ? response : []);
      all = all.concat(results);
      totalPages = response?.total_pages ?? 1;
      page += 1;
    } while (page <= totalPages);
    return all;
  },

  async saveCategory(data) {
    const payload = {
      category_name: data.category_name || data.name,
      description: data.description || '',
      is_active: data.is_active !== undefined ? Boolean(data.is_active) : true
    };

    let requestBody = payload;
    if (data.imageFile instanceof File) {
      const formData = new FormData();
      Object.entries(payload).forEach(([key, value]) => {
        if (value !== undefined && value !== null) formData.append(key, String(value));
      });
      formData.append('category_image', data.imageFile);
      requestBody = formData;
    } else if (data.image === null || data.category_image === null) {
      payload.category_image = null;
    }

    const savedCat = data.id
      ? await api.patch(`/categories/${data.id}/`, requestBody)
      : await api.post('/categories/', requestBody);

    const categoryId = savedCat?.id || data.id;
    if (categoryId) {
      if (Array.isArray(data.deleted_sub_category_ids)) {
        for (const subId of data.deleted_sub_category_ids) {
          await api.delete(`/subcategories/${subId}/`);
        }
      }

      if (Array.isArray(data.sub_categories)) {
        for (const sub of data.sub_categories) {
          const subName = (sub.sub_category_name || sub.name || '').trim();
          if (!subName) continue;
          if (sub.id) {
            await api.patch(`/subcategories/${sub.id}/`, {
              category: categoryId,
              sub_category_name: subName
            });
          } else {
            await api.post('/subcategories/', {
              category: categoryId,
              sub_category_name: subName
            });
          }
        }
      } else if (Array.isArray(data.tags)) {
        for (const tag of data.tags) {
          const subName = String(tag || '').trim();
          if (!subName) continue;
          await api.post('/subcategories/', {
            category: categoryId,
            sub_category_name: subName
          });
        }
      }
    }

    return savedCat;
  },

  async toggleCategoryActive(id, isActive) {
    return await api.patch(`/categories/${id}/`, { is_active: isActive });
  },

  async deleteCategory(id) {
    return await api.delete(`/categories/${id}/`);
  }
};
