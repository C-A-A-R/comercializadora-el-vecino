import { api } from '../../js/api.js';

export const AnalyticsService = {
  async getProductViews(filters = {}) {
    const response = await api.get('/products/?ordering=-total_views');
    const products = response?.results || (Array.isArray(response) ? response : []);

    const top_products = products.map(p => ({
      id: p.id,
      name: p.product_name || 'Producto',
      total_views: p.total_views || 0
    }));

    return { top_products };
  },

  async exportViewsCsv(filters = {}) {
    const data = await this.getProductViews(filters);
    const rows = [
      ['ID', 'Producto', 'Total Vistas']
    ];

    data.top_products.forEach(p => {
      rows.push([p.id, `"${p.name}"`, p.total_views]);
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(e => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `reporte_vistas_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};
