import { ReportService } from '../../services/report.service.js';
import { Toast } from '../../components/ui/Toast.js';
import { ExportCatalogModal } from './export-catalog.modal.js';

export const ReportView = {
  async render() {
    return `
      <div class="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 class="text-2xl font-bold text-deep-obsidian font-display">Exportación de Reportes</h1>
          <p class="text-sm text-gray-500">Genera documentos PDF y hojas Excel del catálogo, promociones e inventarios.</p>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 gap-6">
          <!-- Reporte de Catálogo -->
          <div class="bg-white p-6 rounded-xl border border-slate-border shadow-sm flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <div class="w-10 h-10 rounded-lg bg-blue-50 flex items-center justify-center text-electric-blue">
                <span class="material-symbols-outlined">menu_book</span>
              </div>
              <h3 class="font-bold text-lg text-deep-obsidian font-display">Catálogo de Productos PDF</h3>
              <p class="text-xs text-gray-500">Descarga la lista de productos activos con sus imágenes, precios y especificaciones técnicas.</p>
            </div>
            <button id="download-catalog-btn" class="w-full py-2.5 px-4 bg-electric-blue text-white rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex items-center justify-center gap-2">
              <span class="material-symbols-outlined text-sm">download</span>
              <span>Exportar catálogo PDF</span>
            </button>
          </div>

          <!-- Productos Excel -->
          <div class="bg-white p-6 rounded-xl border border-slate-border shadow-sm flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <div class="w-10 h-10 rounded-lg bg-green-50 flex items-center justify-center text-green-600">
                <span class="material-symbols-outlined">table_view</span>
              </div>
              <h3 class="font-bold text-lg text-deep-obsidian font-display">Reporte de Productos Excel</h3>
              <p class="text-xs text-gray-500">Exporta toda la información activa de productos, categorías, subcategorías y especificaciones.</p>
            </div>
            <button id="download-products-excel-btn" class="w-full py-2.5 px-4 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors flex items-center justify-center gap-2">
              <span class="material-symbols-outlined text-sm">download</span>
              <span>Exportar productos Excel</span>
            </button>
          </div>

          <!-- Categorías Excel -->
          <div class="bg-white p-6 rounded-xl border border-slate-border shadow-sm flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <div class="w-10 h-10 rounded-lg bg-violet-50 flex items-center justify-center text-violet-600">
                <span class="material-symbols-outlined">category</span>
              </div>
              <h3 class="font-bold text-lg text-deep-obsidian font-display">Categorías y Subcategorías Excel</h3>
              <p class="text-xs text-gray-500">Exporta la estructura completa de categorías, subcategorías e imágenes.</p>
            </div>
            <button id="download-categories-excel-btn" class="w-full py-2.5 px-4 bg-violet-600 text-white rounded-lg text-sm font-medium hover:bg-violet-700 transition-colors flex items-center justify-center gap-2">
              <span class="material-symbols-outlined text-sm">download</span>
              <span>Exportar taxonomía Excel</span>
            </button>
          </div>

          <!-- Promociones Excel -->
          <div class="bg-white p-6 rounded-xl border border-slate-border shadow-sm flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <div class="w-10 h-10 rounded-lg bg-amber-50 flex items-center justify-center text-amber-600">
                <span class="material-symbols-outlined">sell</span>
              </div>
              <h3 class="font-bold text-lg text-deep-obsidian font-display">Promociones y Combos Excel</h3>
              <p class="text-xs text-gray-500">Exporta promociones con descuento y combos con sus productos y precios calculados.</p>
            </div>
            <button id="download-discounts-excel-btn" class="w-full py-2.5 px-4 bg-amber-600 text-white rounded-lg text-sm font-medium hover:bg-amber-700 transition-colors flex items-center justify-center gap-2">
              <span class="material-symbols-outlined text-sm">download</span>
              <span>Promociones Excel</span>
            </button>
            <button id="download-combos-excel-btn" class="w-full py-2.5 px-4 bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-black transition-colors flex items-center justify-center gap-2">
              <span class="material-symbols-outlined text-sm">download</span>
              <span>Combos Excel</span>
            </button>
          </div>

          <!-- Reporte de Inventario -->
          <div class="bg-white p-6 rounded-xl border border-slate-border shadow-sm flex flex-col justify-between space-y-4">
            <div class="space-y-2">
              <div class="w-10 h-10 rounded-lg bg-emerald-50 flex items-center justify-center text-emerald-600">
                <span class="material-symbols-outlined">inventory_2</span>
              </div>
              <h3 class="font-bold text-lg text-deep-obsidian font-display">Reporte de Inventario PDF</h3>
              <p class="text-xs text-gray-500">Genera un informe detallado con el stock actual, niveles mínimos, SKU y valor total del inventario.</p>
            </div>
            <button id="download-inventory-btn" class="w-full py-2.5 px-4 bg-slate-800 text-white rounded-lg text-sm font-medium hover:bg-black transition-colors flex items-center justify-center gap-2">
              <span class="material-symbols-outlined text-sm">download</span>
              <span>Exportar inventario PDF</span>
            </button>
          </div>
        </div>
      </div>

      ${ExportCatalogModal.render()}
    `;
  },

  bindEvents() {
    ExportCatalogModal.bindEvents();
    document.getElementById('download-catalog-btn')?.addEventListener('click', () => {
      ExportCatalogModal.open();
    });
    this._bindButton('download-inventory-btn', () => ReportService.downloadInventoryPdf(), 'Inventario');
    this._bindButton('download-products-excel-btn', () => ReportService.downloadProductsExcel(), 'Productos Excel');
    this._bindButton('download-categories-excel-btn', () => ReportService.downloadCategoriesExcel(), 'Taxonomía Excel');
    this._bindButton('download-discounts-excel-btn', () => ReportService.downloadDiscountsExcel(), 'Promociones Excel');
    this._bindButton('download-combos-excel-btn', () => ReportService.downloadCombosExcel(), 'Combos Excel');
  },

  _bindButton(buttonId, downloadFn, label) {
    const btn = document.getElementById(buttonId);
    if (!btn) return;

    btn.addEventListener('click', async () => {
      const originalContent = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `
        <span class="material-symbols-outlined text-sm animate-spin">progress_activity</span>
        <span>Generando reporte...</span>
      `;

      try {
        await downloadFn();
        Toast.show({ message: `Reporte de ${label} descargado con éxito`, type: 'success' });
      } catch (err) {
        Toast.show({ message: `Error al generar el reporte de ${label}. Intente de nuevo.`, type: 'error' });
      } finally {
        btn.disabled = false;
        btn.innerHTML = originalContent;
      }
    });
  }
};