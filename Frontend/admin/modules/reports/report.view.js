import { ReportService, REPORT_TIMEOUTS, REPORT_STAGES } from '../../services/report.service.js';
import { Toast } from '../../components/ui/Toast.js';
import { LongProcessModal } from '../../components/ui/LongProcessModal.js';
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
              <p class="text-[11px] text-gray-400 flex items-center gap-1 pt-1">
                <span class="material-symbols-outlined text-xs">schedule</span>
                <span>Incluye imágenes de catálogo • Espera un poco más</span>
              </p>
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
              <p class="text-[11px] text-gray-400 flex items-center gap-1 pt-1">
                <span class="material-symbols-outlined text-xs">schedule</span>
                <span>Procesamiento completo • Espera ampliada hasta 10 min</span>
              </p>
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
    this._bindButton('download-inventory-btn', (opts) => ReportService.downloadInventoryPdf(opts), {
      label: 'Inventario PDF',
      title: 'Generando Reporte de Inventario PDF',
      subtitle: 'El servidor está procesando todos los productos e imágenes en PDF.',
      stages: REPORT_STAGES.PDF,
      timeoutMs: REPORT_TIMEOUTS.PDF
    });
    this._bindButton('download-products-excel-btn', (opts) => ReportService.downloadProductsExcel(opts), {
      label: 'Productos Excel',
      title: 'Exportando Productos a Excel',
      subtitle: 'Compilando productos, taxonomía y especificaciones.',
      stages: REPORT_STAGES.EXCEL,
      timeoutMs: REPORT_TIMEOUTS.EXCEL
    });
    this._bindButton('download-categories-excel-btn', (opts) => ReportService.downloadCategoriesExcel(opts), {
      label: 'Taxonomía Excel',
      title: 'Exportando Categorías y Subcategorías',
      subtitle: 'Generando hoja Excel con la estructura de categorías.',
      stages: REPORT_STAGES.EXCEL,
      timeoutMs: REPORT_TIMEOUTS.EXCEL
    });
    this._bindButton('download-discounts-excel-btn', (opts) => ReportService.downloadDiscountsExcel(opts), {
      label: 'Promociones Excel',
      title: 'Exportando Promociones a Excel',
      subtitle: 'Generando listado actualizado de promociones con descuento.',
      stages: REPORT_STAGES.EXCEL,
      timeoutMs: REPORT_TIMEOUTS.EXCEL
    });
    this._bindButton('download-combos-excel-btn', (opts) => ReportService.downloadCombosExcel(opts), {
      label: 'Combos Excel',
      title: 'Exportando Combos a Excel',
      subtitle: 'Generando hoja Excel con combos y productos incluidos.',
      stages: REPORT_STAGES.EXCEL,
      timeoutMs: REPORT_TIMEOUTS.EXCEL
    });
  },

  _bindButton(buttonId, downloadFn, config) {
    const btn = document.getElementById(buttonId);
    if (!btn) return;

    const label = typeof config === 'string' ? config : config.label;
    const title = typeof config === 'string' ? `Generando ${label}` : config.title;
    const subtitle = typeof config === 'string'
      ? 'Este proceso puede tardar varios segundos según el volumen de datos.'
      : config.subtitle;
    const stages = typeof config === 'string' ? REPORT_STAGES.PDF : config.stages;
    const timeoutMs = typeof config === 'string' ? REPORT_TIMEOUTS.PDF : config.timeoutMs;

    btn.addEventListener('click', async () => {
      const originalContent = btn.innerHTML;
      btn.disabled = true;
      btn.innerHTML = `
        <span class="material-symbols-outlined text-sm animate-spin">progress_activity</span>
        <span>Procesando...</span>
      `;

      try {
        const { elapsedSeconds } = await LongProcessModal.run({
          title,
          subtitle,
          stages,
          timeoutMs,
          task: ({ signal, onProgress }) => downloadFn({ signal, onProgress, timeoutMs })
        });
        Toast.show({
          message: `Reporte de ${label} descargado con éxito (${elapsedSeconds} s)`,
          type: 'success'
        });
      } catch (err) {
        if (err?.isAborted) {
          Toast.show({ message: `Generación de ${label} cancelada`, type: 'info' });
        } else if (!err?.alreadyReported) {
          Toast.show({
            message: err?.message || `Error al generar el reporte de ${label}. Intente de nuevo.`,
            type: 'error',
            duration: 6000
          });
        }
      } finally {
        btn.disabled = false;
        btn.innerHTML = originalContent;
      }
    });
  }
};