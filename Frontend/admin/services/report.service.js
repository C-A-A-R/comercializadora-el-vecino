import { CONFIG } from '../../js/config.module.js';
import { api } from '../../js/api.js';

export const DEFAULT_REPORT_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutos para reportes/catálogos extensos
export const REPORT_TIMEOUTS = {
  PDF: 10 * 60 * 1000,
  EXCEL: 5 * 60 * 1000
};

export const REPORT_STAGES = {
  PDF: [
    { atSeconds: 0, label: 'Consultando productos y categorías activas...' },
    { atSeconds: 4, label: 'Procesando imágenes y fichas técnicas...' },
    { atSeconds: 18, label: 'Maquetando índice, abridores y páginas PDF...' },
    { atSeconds: 45, label: 'Ensamblando archivo PDF completo (catálogos amplios tardan más)...' }
  ],
  EXCEL: [
    { atSeconds: 0, label: 'Consultando registros en base de datos...' },
    { atSeconds: 4, label: 'Compilando filas, columnas y estilos...' },
    { atSeconds: 15, label: 'Empaquetando libro Excel (.xlsx)...' }
  ]
};

export const ReportService = {
  _extractFilename(contentDisposition, defaultFilename) {
    if (!contentDisposition) return defaultFilename;
    const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
    if (utf8Match && utf8Match[1]) {
      try {
        return decodeURIComponent(utf8Match[1].trim());
      } catch {
        // continuar con match estándar
      }
    }
    const match = contentDisposition.match(/filename="?([^";]+)"?/i);
    return (match && match[1]) ? match[1].trim() : defaultFilename;
  },

  async downloadReport(endpoint, defaultFilename, options = {}) {
    const cleanEndpoint = endpoint.replace(/^\/+/, '');
    const { blob, contentDisposition } = await api.downloadBlob(cleanEndpoint, {
      timeoutMs: options.timeoutMs ?? DEFAULT_REPORT_TIMEOUT_MS,
      signal: options.signal,
      onProgress: options.onProgress
    });

    const filename = this._extractFilename(contentDisposition, defaultFilename);
    this._triggerDownload(blob, filename);
    return { filename, sizeBytes: blob.size };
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

  async downloadCatalogPdf(options = {}, requestOptions = {}) {
    const today = new Date().toISOString().split('T')[0];
    const query = this.buildCatalogExportParams(options);
    const endpoint = query ? `catalog/export-pdf/?${query}` : 'catalog/export-pdf/';
    return this.downloadReport(endpoint, `catalogo_el_vecino_${today}.pdf`, {
      timeoutMs: REPORT_TIMEOUTS.PDF,
      ...requestOptions
    });
  },

  async downloadInventoryPdf(requestOptions = {}) {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport('catalog/export-pdf/', `inventario_el_vecino_${today}.pdf`, {
      timeoutMs: REPORT_TIMEOUTS.PDF,
      ...requestOptions
    });
  },

  async downloadProductsExcel(requestOptions = {}) {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport('reports/productos/?tipo=excel', `reporte_productos_${today}.xlsx`, {
      timeoutMs: REPORT_TIMEOUTS.EXCEL,
      ...requestOptions
    });
  },

  async downloadCategoriesExcel(requestOptions = {}) {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport(
      'reports/categorias-subcategorias/?tipo=excel',
      `reporte_categorias_subcategorias_${today}.xlsx`,
      {
        timeoutMs: REPORT_TIMEOUTS.EXCEL,
        ...requestOptions
      }
    );
  },

  async downloadDiscountsExcel(requestOptions = {}) {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport(
      'promotions/reports/promociones/?tipo=excel',
      `reporte_promociones_${today}.xlsx`,
      {
        timeoutMs: REPORT_TIMEOUTS.EXCEL,
        ...requestOptions
      }
    );
  },

  async downloadCombosExcel(requestOptions = {}) {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport(
      'promotions/reports/combos/?tipo=excel',
      `reporte_promociones_combos_${today}.xlsx`,
      {
        timeoutMs: REPORT_TIMEOUTS.EXCEL,
        ...requestOptions
      }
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
    setTimeout(() => {
      window.URL.revokeObjectURL(url);
      a.remove();
    }, 1500);
  }
};
