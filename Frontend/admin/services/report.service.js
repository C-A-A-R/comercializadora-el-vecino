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

    const baseUrl = (CONFIG?.API_BASE_URL || 'http://localhost:8000/api').replace(/\/+$/, '');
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

  async downloadCatalogPdf() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport('catalog/export-pdf/', `catalogo_el_vecino_${today}.pdf`);
  },

  async downloadInventoryPdf() {
    const today = new Date().toISOString().split('T')[0];
    return this.downloadReport('catalog/export-pdf/', `inventario_el_vecino_${today}.pdf`);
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
