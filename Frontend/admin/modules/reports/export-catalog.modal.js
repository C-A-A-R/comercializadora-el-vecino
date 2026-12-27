import { CategoryService } from '../../services/category.service.js';
import { ReportService, REPORT_TIMEOUTS, REPORT_STAGES } from '../../services/report.service.js';
import { Toast } from '../../components/ui/Toast.js';
import { LongProcessModal } from '../../components/ui/LongProcessModal.js';

export const ExportCatalogModal = {
  categories: [],
  subcategories: [],
  lastCount: null,
  state: {
    scope: 'all', // 'all' | 'filtered'
    category: '',
    sub_category: '',
    status: 'active', // 'active' | 'all' | 'inactive'
    min_price: '',
    max_price: '',
    include_index: true,
    include_prices: true,
    format: 'pdf' // 'pdf' | 'link'
  },
  countDebounceTimer: null,

  render() {
    return `
      <dialog id="modal-export-catalog" class="rounded-2xl border border-slate-border shadow-2xl p-0 max-w-2xl w-[95vw] backdrop:bg-deep-obsidian/60 bg-white text-deep-obsidian font-body">
        <div class="flex flex-col max-h-[90vh]">
          <!-- Header -->
          <div class="px-6 py-5 border-b border-slate-border flex items-start justify-between gap-4">
            <div>
              <h2 class="font-display text-xl font-bold text-deep-obsidian leading-tight">
                Exportar catálogo de productos
              </h2>
              <p class="text-xs text-gray-500 mt-1">
                Configura el alcance, filtros y contenido del catálogo para exportar
              </p>
            </div>
            <button
              type="button"
              id="btn-close-export-modal"
              class="p-1.5 text-gray-400 hover:text-deep-obsidian hover:bg-slate-surface rounded-lg transition cursor-pointer"
              aria-label="Cerrar modal"
            >
              <span class="material-symbols-outlined text-xl">close</span>
            </button>
          </div>

          <!-- Body -->
          <div class="px-6 py-5 space-y-5 overflow-y-auto">
            <!-- 1. Alcance de la exportación -->
            <div class="space-y-2">
              <label class="block text-xs font-bold text-deep-obsidian uppercase tracking-wider">
                Alcance de la exportación
              </label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-scope="all"
                  class="export-scope-btn flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left text-sm font-semibold transition cursor-pointer border-electric-blue bg-blue-50/60 text-deep-obsidian"
                >
                  <span class="scope-radio w-4 h-4 rounded-full border-2 border-electric-blue flex items-center justify-center flex-shrink-0">
                    <span class="w-2 h-2 rounded-full bg-electric-blue"></span>
                  </span>
                  <span>Exportar todos los productos</span>
                </button>

                <button
                  type="button"
                  data-scope="filtered"
                  class="export-scope-btn flex items-center gap-2.5 px-4 py-3 rounded-xl border text-left text-sm font-semibold transition cursor-pointer border-slate-border bg-white text-gray-700 hover:bg-slate-surface"
                >
                  <span class="scope-radio w-4 h-4 rounded-full border-2 border-gray-300 flex items-center justify-center flex-shrink-0">
                    <span class="w-2 h-2 rounded-full bg-transparent"></span>
                  </span>
                  <span>Filtrar productos</span>
                </button>
              </div>
            </div>

            <!-- 2. Filtros de productos -->
            <div class="space-y-3">
              <label class="block text-xs font-bold text-deep-obsidian uppercase tracking-wider">
                Filtros de productos
              </label>

              <div id="export-filters-group" class="space-y-3 opacity-50 pointer-events-none transition-opacity">
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label class="block text-xs font-medium text-gray-600 mb-1" for="export-filter-category">
                      Categoría
                    </label>
                    <select
                      id="export-filter-category"
                      class="w-full px-3 py-2.5 bg-white border border-slate-border rounded-xl text-sm text-deep-obsidian focus:outline-none focus:ring-2 focus:ring-electric-blue cursor-pointer"
                    >
                      <option value="">Todas</option>
                    </select>
                  </div>

                  <div>
                    <label class="block text-xs font-medium text-gray-600 mb-1" for="export-filter-subcategory">
                      Subcategoría
                    </label>
                    <select
                      id="export-filter-subcategory"
                      class="w-full px-3 py-2.5 bg-white border border-slate-border rounded-xl text-sm text-deep-obsidian focus:outline-none focus:ring-2 focus:ring-electric-blue cursor-pointer"
                    >
                      <option value="">Todas</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label class="block text-xs font-medium text-gray-600 mb-1">
                    Rango de precio mayoreo
                  </label>
                  <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      id="export-filter-min-price"
                      placeholder="Mín ($100)"
                      class="w-full px-3 py-2.5 bg-white border border-slate-border rounded-xl text-sm text-deep-obsidian placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-electric-blue"
                    >
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      id="export-filter-max-price"
                      placeholder="Máx ($5,000)"
                      class="w-full px-3 py-2.5 bg-white border border-slate-border rounded-xl text-sm text-deep-obsidian placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-electric-blue"
                    >
                  </div>
                </div>
              </div>

              <!-- Estado de productos (aplica siempre) -->
              <div>
                <div class="flex items-center justify-between mb-1">
                  <label class="block text-xs font-medium text-gray-600" for="export-filter-status">
                    Estado de productos
                  </label>
                  <span class="px-2 py-0.5 rounded-md bg-slate-surface border border-slate-border text-[11px] font-medium text-gray-500">
                    También puedes incluir inactivos
                  </span>
                </div>
                <select
                  id="export-filter-status"
                  class="w-full px-3 py-2.5 bg-white border border-slate-border rounded-xl text-sm text-deep-obsidian focus:outline-none focus:ring-2 focus:ring-electric-blue cursor-pointer"
                >
                  <option value="active">Solo productos activos (por defecto)</option>
                  <option value="all">Todos los productos (incluye inactivos)</option>
                  <option value="inactive">Solo productos inactivos</option>
                </select>
              </div>
            </div>

            <!-- 3. Opciones de contenido -->
            <div class="space-y-2">
              <label class="block text-xs font-bold text-deep-obsidian uppercase tracking-wider">
                Opciones de contenido
              </label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <span class="block text-xs font-medium text-gray-600 mb-1.5">Índice</span>
                  <div class="grid grid-cols-2 rounded-xl border border-slate-border overflow-hidden bg-white p-0.5 gap-0.5">
                    <button
                      type="button"
                      data-index-opt="true"
                      class="export-index-btn py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer bg-slate-surface text-deep-obsidian border border-slate-border"
                    >
                      Con índice
                    </button>
                    <button
                      type="button"
                      data-index-opt="false"
                      class="export-index-btn py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer text-gray-500 hover:bg-slate-surface/60"
                    >
                      Sin índice
                    </button>
                  </div>
                </div>

                <div>
                  <span class="block text-xs font-medium text-gray-600 mb-1.5">Precios</span>
                  <div class="grid grid-cols-2 rounded-xl border border-slate-border overflow-hidden bg-white p-0.5 gap-0.5">
                    <button
                      type="button"
                      data-prices-opt="true"
                      class="export-prices-btn py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer bg-slate-surface text-deep-obsidian border border-slate-border"
                    >
                      Con precio
                    </button>
                    <button
                      type="button"
                      data-prices-opt="false"
                      class="export-prices-btn py-2 px-3 rounded-lg text-xs font-semibold transition cursor-pointer text-gray-500 hover:bg-slate-surface/60"
                    >
                      Sin precio
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- 4. Formato de descarga (sin Excel/CSV) -->
            <div class="space-y-2">
              <label class="block text-xs font-bold text-deep-obsidian uppercase tracking-wider">
                Formato de descarga
              </label>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-format="pdf"
                  class="export-format-btn flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer border-electric-blue bg-blue-50/60 text-electric-blue"
                >
                  <span class="material-symbols-outlined text-base">picture_as_pdf</span>
                  <span>PDF (Catálogo visual)</span>
                </button>

                <button
                  type="button"
                  data-format="link"
                  class="export-format-btn flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border text-xs font-bold transition cursor-pointer border-slate-border bg-white text-gray-700 hover:bg-slate-surface"
                >
                  <span class="material-symbols-outlined text-base">link</span>
                  <span>Enlace para compartir</span>
                </button>
              </div>
            </div>
          </div>

          <!-- Footer -->
          <div class="px-6 py-4 border-t border-slate-border bg-slate-surface/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-b-2xl">
            <span id="export-preview-count" class="text-xs font-medium text-gray-500">
              Calculando productos seleccionados...
            </span>
            <div class="flex items-center justify-end gap-2.5">
              <button
                type="button"
                id="btn-cancel-export-modal"
                class="px-4 py-2 rounded-xl border border-slate-border bg-white text-xs font-semibold text-gray-700 hover:bg-slate-surface transition cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                id="btn-confirm-export-catalog"
                class="px-5 py-2 rounded-xl bg-electric-blue hover:bg-blue-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <span class="material-symbols-outlined text-sm">download</span>
                <span>Exportar catálogo</span>
              </button>
            </div>
          </div>
        </div>
      </dialog>
    `;
  },

  async open() {
    const modal = document.getElementById('modal-export-catalog');
    if (!modal) return;

    this.resetState();
    modal.showModal();

    await this.loadTaxonomyOptions();
    this.updateCountPreview();
  },

  close() {
    document.getElementById('modal-export-catalog')?.close();
  },

  resetState() {
    this.state = {
      scope: 'all',
      category: '',
      sub_category: '',
      status: 'active',
      min_price: '',
      max_price: '',
      include_index: true,
      include_prices: true,
      format: 'pdf'
    };

    const catSelect = document.getElementById('export-filter-category');
    const subSelect = document.getElementById('export-filter-subcategory');
    const statusSelect = document.getElementById('export-filter-status');
    const minInput = document.getElementById('export-filter-min-price');
    const maxInput = document.getElementById('export-filter-max-price');

    if (catSelect) catSelect.value = '';
    if (subSelect) subSelect.value = '';
    if (statusSelect) statusSelect.value = 'active';
    if (minInput) minInput.value = '';
    if (maxInput) maxInput.value = '';

    this._syncScopeUI();
    this._syncToggleUI('.export-index-btn', 'indexOpt', 'true');
    this._syncToggleUI('.export-prices-btn', 'pricesOpt', 'true');
    this._syncFormatUI();
  },

  async loadTaxonomyOptions() {
    try {
      const [cats, subs] = await Promise.all([
        CategoryService.listAllCategories(),
        CategoryService.listSubCategories()
      ]);
      this.categories = Array.isArray(cats) ? cats : [];
      this.subcategories = Array.isArray(subs) ? subs : [];

      const catSelect = document.getElementById('export-filter-category');
      if (catSelect) {
        catSelect.innerHTML = '<option value="">Todas</option>' +
          this.categories.map(c => `<option value="${c.id}">${c.name || c.category_name}</option>`).join('');
      }
      this._populateSubcategories('');
    } catch (err) {
      console.warn('[ExportCatalogModal] Error cargando categorías/subcategorías:', err);
    }
  },

  _populateSubcategories(categoryId) {
    const subSelect = document.getElementById('export-filter-subcategory');
    if (!subSelect) return;

    const list = categoryId
      ? this.subcategories.filter(s => String(s.category) === String(categoryId))
      : this.subcategories;

    subSelect.innerHTML = '<option value="">Todas</option>' +
      list.map(s => `<option value="${s.id}">${s.sub_category_name}</option>`).join('');
  },

  _syncScopeUI() {
    const isFiltered = this.state.scope === 'filtered';
    const filtersGroup = document.getElementById('export-filters-group');
    if (filtersGroup) {
      filtersGroup.classList.toggle('opacity-50', !isFiltered);
      filtersGroup.classList.toggle('pointer-events-none', !isFiltered);
    }

    document.querySelectorAll('.export-scope-btn').forEach(btn => {
      const active = btn.dataset.scope === this.state.scope;
      btn.classList.toggle('border-electric-blue', active);
      btn.classList.toggle('bg-blue-50/60', active);
      btn.classList.toggle('text-deep-obsidian', active);
      btn.classList.toggle('border-slate-border', !active);
      btn.classList.toggle('bg-white', !active);
      btn.classList.toggle('text-gray-700', !active);

      const radioOuter = btn.querySelector('.scope-radio');
      const radioInner = radioOuter?.querySelector('span');
      if (radioOuter && radioInner) {
        radioOuter.classList.toggle('border-electric-blue', active);
        radioOuter.classList.toggle('border-gray-300', !active);
        radioInner.classList.toggle('bg-electric-blue', active);
        radioInner.classList.toggle('bg-transparent', !active);
      }
    });
  },

  _syncToggleUI(selector, dataKey, activeVal) {
    document.querySelectorAll(selector).forEach(btn => {
      const active = btn.dataset[dataKey] === String(activeVal);
      btn.classList.toggle('bg-slate-surface', active);
      btn.classList.toggle('text-deep-obsidian', active);
      btn.classList.toggle('border', active);
      btn.classList.toggle('border-slate-border', active);
      btn.classList.toggle('text-gray-500', !active);
    });
  },

  _syncFormatUI() {
    document.querySelectorAll('.export-format-btn').forEach(btn => {
      const active = btn.dataset.format === this.state.format;
      btn.classList.toggle('border-electric-blue', active);
      btn.classList.toggle('bg-blue-50/60', active);
      btn.classList.toggle('text-electric-blue', active);
      btn.classList.toggle('border-slate-border', !active);
      btn.classList.toggle('bg-white', !active);
      btn.classList.toggle('text-gray-700', !active);
    });

    const confirmBtn = document.getElementById('btn-confirm-export-catalog');
    if (confirmBtn) {
      confirmBtn.innerHTML = this.state.format === 'link'
        ? '<span class="material-symbols-outlined text-sm">content_copy</span><span>Copiar enlace</span>'
        : '<span class="material-symbols-outlined text-sm">download</span><span>Exportar catálogo</span>';
    }
  },

  async updateCountPreview() {
    const label = document.getElementById('export-preview-count');
    if (!label) return;
    label.textContent = 'Calculando productos seleccionados...';

    try {
      const count = await ReportService.getCatalogExportCount(this.state);
      this.lastCount = count;
      label.textContent = `~ ${count} ${count === 1 ? 'producto seleccionado' : 'productos seleccionados'} para exportar`;
    } catch {
      this.lastCount = null;
      label.textContent = 'Listo para exportar catálogo';
    }
  },

  scheduleCountUpdate() {
    clearTimeout(this.countDebounceTimer);
    this.countDebounceTimer = setTimeout(() => this.updateCountPreview(), 250);
  },

  bindEvents() {
    const modal = document.getElementById('modal-export-catalog');
    if (!modal) return;

    document.getElementById('btn-close-export-modal')?.addEventListener('click', () => this.close());
    document.getElementById('btn-cancel-export-modal')?.addEventListener('click', () => this.close());

    modal.addEventListener('click', (e) => {
      const rect = modal.getBoundingClientRect();
      const inside = rect.top <= e.clientY && e.clientY <= rect.top + rect.height &&
        rect.left <= e.clientX && e.clientX <= rect.left + rect.width;
      if (!inside) this.close();
    });

    // Alcance
    document.querySelectorAll('.export-scope-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.scope = btn.dataset.scope;
        this._syncScopeUI();
        this.scheduleCountUpdate();
      });
    });

    // Categoría & Subcategoría
    document.getElementById('export-filter-category')?.addEventListener('change', (e) => {
      this.state.category = e.target.value;
      this.state.sub_category = '';
      this._populateSubcategories(this.state.category);
      this.scheduleCountUpdate();
    });

    document.getElementById('export-filter-subcategory')?.addEventListener('change', (e) => {
      this.state.sub_category = e.target.value;
      this.scheduleCountUpdate();
    });

    document.getElementById('export-filter-status')?.addEventListener('change', (e) => {
      this.state.status = e.target.value;
      this.scheduleCountUpdate();
    });

    document.getElementById('export-filter-min-price')?.addEventListener('input', (e) => {
      this.state.min_price = e.target.value;
      this.scheduleCountUpdate();
    });

    document.getElementById('export-filter-max-price')?.addEventListener('input', (e) => {
      this.state.max_price = e.target.value;
      this.scheduleCountUpdate();
    });

    // Índice & Precios
    document.querySelectorAll('.export-index-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.include_index = btn.dataset.indexOpt === 'true';
        this._syncToggleUI('.export-index-btn', 'indexOpt', btn.dataset.indexOpt);
      });
    });

    document.querySelectorAll('.export-prices-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.include_prices = btn.dataset.pricesOpt === 'true';
        this._syncToggleUI('.export-prices-btn', 'pricesOpt', btn.dataset.pricesOpt);
      });
    });

    // Formato
    document.querySelectorAll('.export-format-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.state.format = btn.dataset.format;
        this._syncFormatUI();
      });
    });

    // Confirmar exportación
    const confirmBtn = document.getElementById('btn-confirm-export-catalog');
    confirmBtn?.addEventListener('click', async () => {
      if (this.state.format === 'link') {
        const shareUrl = ReportService.buildCatalogShareUrl(this.state);
        try {
          await navigator.clipboard.writeText(shareUrl);
          Toast.show({ message: 'Enlace del catálogo copiado al portapapeles', type: 'success' });
        } catch {
          Toast.show({ message: shareUrl, type: 'info' });
        }
        return;
      }

      const originalHtml = confirmBtn.innerHTML;
      confirmBtn.disabled = true;
      confirmBtn.innerHTML = `
        <span class="material-symbols-outlined text-sm animate-spin">progress_activity</span>
        <span>Preparando...</span>
      `;

      const estimatedHint = Number.isFinite(this.lastCount)
        ? `Incluye ${this.lastCount} ${this.lastCount === 1 ? 'producto' : 'productos'} en el catálogo`
        : '';

      try {
        const { elapsedSeconds } = await LongProcessModal.run({
          title: 'Generando Catálogo PDF',
          subtitle: 'Compilando categorías, imágenes y especificaciones de tus productos.',
          estimatedHint,
          timeoutMs: REPORT_TIMEOUTS.PDF,
          stages: REPORT_STAGES.PDF,
          task: ({ signal, onProgress }) =>
            ReportService.downloadCatalogPdf(this.state, {
              signal,
              onProgress,
              timeoutMs: REPORT_TIMEOUTS.PDF
            })
        });
        Toast.show({
          message: `Catálogo PDF descargado con éxito`,
          type: 'success'
        });
        this.close();
      } catch (err) {
        if (err?.isAborted) {
          Toast.show({ message: 'Generación del catálogo cancelada', type: 'info' });
        } else {
          console.error('[ExportCatalogModal] Error al exportar catálogo:', err);
          if (!err?.alreadyReported) {
            Toast.show({
              message: err?.message || 'Error al generar el catálogo PDF. Intente de nuevo.',
              type: 'error',
              duration: 6000
            });
          }
        }
      } finally {
        confirmBtn.disabled = false;
        confirmBtn.innerHTML = originalHtml;
      }
    });
  }
};
