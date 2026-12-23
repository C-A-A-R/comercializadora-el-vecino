import { CONFIG } from '../../js/config.module.js';
import { api } from '../../js/api.js';

export const ReportService = {
  async downloadReport(endpoint, defaultFilename) {
    const token = api.getToken()
      || sessionStorage.getItem('ev_admin_token')
      || localStorage.getItem('ev_admin_token');

    const headers = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const baseUrl = (CONFIG?.API_BASE_URL || 'https://api.comercializadoraelvecino.com/api').replace(/\/+$/, '');
    const cleanEndpoint = endpoint.replace(/^\/+/, '');

    const response = await fetch(`${baseUrl}/${cleanEndpoint}`, {
      method: 'GET',
      headers
    });

    if (!response.ok) {
      throw new Error(`Error en descarga de reporte: HTTP ${response.status}`);
    }

    const blob = await response.blob();
    const contentDisposition = response.headers.get('Content-Disposition');
    let filename = defaultFilename;

    if (contentDisposition) {
      const match = contentDisposition.match(/filename="?([^"]+)"?/);
      if (match && match[1]) filename = match[1];
    }

    this._triggerDownload(blob, filename);
  },

  buildCatalogExportParams(options = {}) {
    const params = new URLSearchParams();

    if (options.scope === 'filtered') {
      if (options.category) params.set('category', String(options.category));
      if (options.sub_category) params.set('sub_category', String(options.sub_category));
      if (options.min_price !== undefined && options.min_price !== '' && options.min_price !== null) {
        params.set('min_price', String(options.min_price));
      }
      if (options.max_price !== undefined && options.max_price !== '' && options.max_price !== null) {
        params.set('max_price', String(options.max_price));
      }
    }

    if (options.status && options.status !== 'active') {
      params.set('status', options.status);
    }

    if (options.include_index !== undefined) {
      params.set('include_index', options.include_index ? 'true' : 'false');
    }
    if (options.include_prices !== undefined) {
      params.set('include_prices', options.include_prices ? 'true' : 'false');
    }

    return params.toString();
  },

  buildCatalogExportUrl(options = {}) {
    const baseUrl = (CONFIG?.API_BASE_URL || 'https://api.comercializadoraelvecino.com/api').replace(/\/+$/, '');
    const query = this.buildCatalogExportParams(options);
    return query ? `${baseUrl}/catalog/export-pdf/?${query}` : `${baseUrl}/catalog/export-pdf/`;
  },

  buildCatalogShareUrl(options = {}) {
    const catalogUrl = new URL('../client/modules/product/product.html', window.location.href);
    const params = new URLSearchParams();

    if (options.scope === 'filtered') {
      if (options.category) params.set('cat', String(options.category));
      if (options.sub_category) params.set('subcat', String(options.sub_category));
      if (options.min_price !== undefined && options.min_price !== '' && options.min_price !== null) {
        params.set('min_price', String(options.min_price));
      }
      if (options.max_price !== undefined && options.max_price !== '' && options.max_price !== null) {
        params.set('max_price', String(options.max_price));
      }
    }

    if (options.status && options.status !== 'active') {
      params.set('status', options.status);
    }

    if (options.include_prices === false) {
      params.set('include_prices', 'false');
    }

    const query = params.toString();
    return query ? `${catalogUrl.href}?${query}` : catalogUrl.href;
  },

  async getCatalogExportCount(options = {}) {
    const query = this.buildCatalogExportParams(options);
    const endpoint = query ? `/catalog/export-count/?${query}` : '/catalog/export-count/';
    const response = await api.get(endpoint);
    return Number(response?.count ?? 0);
  },

  async downloadCatalogPdf(options = {}) {
    const today = new Date().toISOString().split('T')[0];
    const query = this.buildCatalogExportParams(options);
    const endpoint = query ? `catalog/export-pdf/?${query}` : 'catalog/export-pdf/';
    return this.downloadReport(endpoint, `catalogo_el_vecino_${today}.pdf`);
  },

  async downloadInventoryPdf() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport('catalog/export-pdf/', `inventario_el_vecino_${today}.pdf`);
  },

  async downloadProductsExcel() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport('reports/productos/?tipo=excel', `reporte_productos_${today}.xlsx`);
  },

  async downloadCategoriesExcel() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport(
      'reports/categorias-subcategorias/?tipo=excel',
      `reporte_categorias_subcategorias_${today}.xlsx`
    );
  },

  async downloadDiscountsExcel() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport(
      'promotions/reports/promociones/?tipo=excel',
      `reporte_promociones_${today}.xlsx`
    );
  },

  async downloadCombosExcel() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport(
      'promotions/reports/combos/?tipo=excel',
      `reporte_promociones_combos_${today}.xlsx`
    );
  },

  _triggerDownload(blob, filename) {
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  }
};
