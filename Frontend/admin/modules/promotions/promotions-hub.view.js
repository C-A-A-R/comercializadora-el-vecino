import { ComboService } from '../../services/combo.service.js';
import { PromotionService } from '../../services/promotion.service.js';
import { Toast } from '../../components/ui/Toast.js';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog.js';
import { Pagination } from '../../components/ui/Pagination.js';

export const PromotionsHubView = {
  activeMainTab: 'combos', // 'combos' | 'promotions'
  
  // Datos de Combos
  allCombos: [],
  combos: [],
  comboTab: 'all',
  comboPage: 1,
  comboPageSize: 12,
  comboTotalItems: 0,
  comboAllCount: 0,
  comboActiveCount: 0,
  comboPausedCount: 0,
  comboTotalPages: 1,
  comboSearchQuery: '',
  comboDebounceTimer: null,

  // Datos de Promociones
  allPromotions: [],
  promotions: [],
  promoFilter: '',
  promoPage: 1,
  promoPageSize: 12,
  promoTotalItems: 0,
  promoTotalPages: 1,
  promoSearchQuery: '',
  promoStatusFilter: '',
  promoDebounceTimer: null,
  selectedDaysToRenew: 30,

  async fetchCombosPage(page = 1) {
    this.comboPage = page;
    const combosData = await ComboService.list({
      page: this.comboPage,
      page_size: this.comboPageSize,
      search: this.comboSearchQuery || undefined,
      tab: this.comboTab !== 'all' ? this.comboTab : undefined
    });
    this.allCombos = combosData.results || [];
    this.combos = [...this.allCombos];
    this.comboTotalItems = combosData.total_items ?? this.combos.length;
    this.comboAllCount = combosData.all_count ?? this.comboTotalItems;
    this.comboActiveCount = combosData.active_count ?? this.combos.filter(c => c.is_active).length;
    this.comboPausedCount = combosData.paused_count ?? Math.max(0, this.comboAllCount - this.comboActiveCount);
    this.comboTotalPages = combosData.total_pages ?? 1;
    this.comboPage = combosData.current_page ?? page;
  },

  async fetchPromosPage(page = 1) {
    this.promoPage = page;
    const promosData = await PromotionService.list({
      page: this.promoPage,
      page_size: this.promoPageSize,
      search: this.promoSearchQuery || undefined,
      status: this.promoStatusFilter || undefined
    });
    this.allPromotions = promosData.results || [];
    this.promotions = [...this.allPromotions];
    this.promoTotalItems = promosData.total_items ?? this.promotions.length;
    this.promoTotalPages = promosData.total_pages ?? 1;
    this.promoPage = promosData.current_page ?? page;
  },

  async render(initialTab = null) {
    if (initialTab) {
      this.activeMainTab = initialTab === 'promotions' ? 'promotions' : 'combos';
    }
    this.comboPage = 1;
    this.comboTab = 'all';
    this.promoPage = 1;
    this.comboSearchQuery = '';
    this.promoSearchQuery = '';
    this.promoStatusFilter = '';

    try {
      await Promise.all([
        this.fetchCombosPage(1),
        this.fetchPromosPage(1)
      ]);
    } catch (err) {
      console.error('[PromotionsHubView] Error al cargar datos:', err);
      this.allCombos = [];
      this.combos = [];
      this.allPromotions = [];
      this.promotions = [];
      this.comboTotalItems = 0;
      this.promoTotalItems = 0;
    }

    const totalCombos = this.comboAllCount || this.comboTotalItems || this.allCombos.length;
    const activeCombos = this.comboActiveCount;
    const pausedCombos = this.comboPausedCount;
    const totalPromos = this.promoTotalItems || this.allPromotions.length;
    const activePromos = this.allPromotions.filter(p => p.is_active).length;
    const totalOffers = totalCombos + totalPromos;

    return `
      <div class="space-y-6">
        <!-- Encabezado Principal y Acciones -->
        <div class="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-bold uppercase tracking-wider text-electric-blue bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-100">
                Catálogo Promocional
              </span>
              <span class="text-xs text-gray-400">/</span>
              <span class="text-xs font-semibold text-gray-500">Ofertas & Paquetes</span>
            </div>
            <h1 class="text-2xl font-bold text-deep-obsidian font-display">Promociones & Combos</h1>
            <p class="text-sm text-gray-500">Gestione los paquetes de combos y campañas promocionales del catálogo.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            <a href="#/combos/new" class="inline-flex items-center gap-1.5 bg-electric-blue text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-blue-700 transition shadow-sm">
              <span class="material-symbols-outlined text-base">package_2</span>
              + Armar Nuevo Combo
            </a>
            <a href="#/promotions/new" class="inline-flex items-center gap-1.5 bg-slate-800 text-white px-3.5 py-2 rounded-lg text-xs font-bold hover:bg-black transition shadow-sm">
              <span class="material-symbols-outlined text-base">sell</span>
              + Nueva Promoción
            </a>
          </div>
        </div>

        <!-- Tarjetas Rápidas de Resumen -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div class="bg-white p-4 rounded-xl border border-slate-border shadow-sm flex items-center justify-between">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Ofertas</p>
              <p class="text-2xl font-bold text-deep-obsidian mt-0.5">${totalOffers}</p>
              <p class="text-[11px] text-gray-400">${totalCombos} combos · ${totalPromos} promociones</p>
            </div>
            <div class="p-2.5 bg-purple-50 text-purple-600 rounded-xl">
              <span class="material-symbols-outlined text-xl">auto_awesome_motion</span>
            </div>
          </div>

          <div class="bg-white p-4 rounded-xl border border-slate-border shadow-sm flex items-center justify-between">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Combos Activos</p>
              <p class="text-2xl font-bold text-emerald-600 mt-0.5" id="kpi-hub-active-combos">${activeCombos}</p>
              <p class="text-[11px] text-gray-400">Paquetes para cotización</p>
            </div>
            <div class="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl">
              <span class="material-symbols-outlined text-xl">package_2</span>
            </div>
          </div>

          <div class="bg-white p-4 rounded-xl border border-slate-border shadow-sm flex items-center justify-between">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Promociones Activas</p>
              <p class="text-2xl font-bold text-blue-600 mt-0.5" id="kpi-hub-active-promos">${activePromos}</p>
              <p class="text-[11px] text-gray-400">Campañas vigentes</p>
            </div>
            <div class="p-2.5 bg-blue-50 text-electric-blue rounded-xl">
              <span class="material-symbols-outlined text-xl">sell</span>
            </div>
          </div>
        </div>

        <!-- Selector Principal de Pestañas (Combos vs Promociones) -->
        <div class="flex items-center gap-2 border-b border-slate-border pb-px">
          <button 
            id="tab-btn-combos" 
            class="main-hub-tab flex items-center gap-2 px-5 py-3 border-b-2 font-display text-sm font-bold transition ${this.activeMainTab === 'combos' ? 'border-electric-blue text-electric-blue bg-blue-50/50 rounded-t-xl' : 'border-transparent text-gray-500 hover:text-gray-800'}"
          >
            <span class="material-symbols-outlined text-lg">package_2</span>
            <span>Paquetes & Combos (${totalCombos})</span>
          </button>
          <button 
            id="tab-btn-promos" 
            class="main-hub-tab flex items-center gap-2 px-5 py-3 border-b-2 font-display text-sm font-bold transition ${this.activeMainTab === 'promotions' ? 'border-electric-blue text-electric-blue bg-blue-50/50 rounded-t-xl' : 'border-transparent text-gray-500 hover:text-gray-800'}"
          >
            <span class="material-symbols-outlined text-lg">sell</span>
            <span>Promociones de Productos (${totalPromos})</span>
          </button>
        </div>

        <!-- CONTENIDO TAB 1: COMBOS & PAQUETES -->
        <div id="hub-combos-section" class="${this.activeMainTab === 'combos' ? 'space-y-6' : 'hidden space-y-6'}">
          <!-- Filtros de Combos -->
          <div class="bg-white p-4 rounded-xl border border-slate-border shadow-sm space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div class="flex flex-wrap items-center gap-1.5" id="hub-combo-subtabs">
                <button data-combo-tab="all" class="combo-subtab px-3 py-1.5 rounded-lg text-xs font-bold bg-deep-obsidian text-white transition">
                  TODOS (${totalCombos})
                </button>
                <button data-combo-tab="active" class="combo-subtab px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-surface text-gray-600 hover:bg-gray-200 transition">
                  COMBOS ACTIVOS (${activeCombos})
                </button>
                <button data-combo-tab="paused" class="combo-subtab px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-surface text-gray-600 hover:bg-gray-200 transition">
                  PAUSADOS (${pausedCombos})
                </button>
              </div>
              <span id="hub-combos-count" class="text-xs font-bold text-gray-500">
                Mostrando ${this.combos.length} de ${totalCombos} combos
              </span>
            </div>

            <!-- Buscador de Combos -->
            <div class="relative">
              <span class="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-xl pointer-events-none">search</span>
              <input 
                type="text" 
                id="hub-combo-search" 
                placeholder="Buscar combo por SKU, nombre o producto incluido..." 
                class="w-full pl-11 pr-10 py-2.5 bg-slate-surface border border-slate-border rounded-lg text-sm text-deep-obsidian placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-electric-blue focus:bg-white transition"
              />
            </div>
          </div>

          <!-- Tabla de Combos -->
          <div class="bg-white rounded-xl border border-slate-border shadow-sm overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-surface border-b border-slate-border text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                    <th class="px-5 py-4 w-72">Combo e Identificador</th>
                    <th class="px-5 py-4">Productos Incluidos</th>
                    <th class="px-5 py-4 text-center w-36">Precio Fijo</th>
                    <th class="px-5 py-4 text-center w-28">Estado</th>
                    <th class="px-5 py-4 text-right w-36">Acciones</th>
                  </tr>
                </thead>
                <tbody id="hub-combos-table-body" class="divide-y divide-slate-border text-sm text-deep-obsidian">
                  ${this.renderCombosRows(this.combos)}
                </tbody>
              </table>
            </div>
          </div>

          <div id="hub-combos-pagination-container">
            ${Pagination.render({
              currentPage: this.comboPage,
              totalPages: this.comboTotalPages,
              totalItems: this.comboTotalItems,
              pageSize: this.comboPageSize,
              itemLabel: 'combos'
            })}
          </div>
        </div>

        <!-- CONTENIDO TAB 2: PROMOCIONES DE PRODUCTOS -->
        <div id="hub-promos-section" class="${this.activeMainTab === 'promotions' ? 'space-y-6' : 'hidden space-y-6'}">
          <!-- Filtros de Promociones -->
          <div class="bg-white p-4 rounded-xl border border-slate-border shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="relative flex-1">
              <span class="material-symbols-outlined absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 text-xl pointer-events-none">search</span>
              <input 
                type="text" 
                id="hub-promo-search" 
                placeholder="Buscar promoción por nombre o producto..." 
                class="w-full pl-11 pr-10 py-2.5 bg-slate-surface border border-slate-border rounded-lg text-sm text-deep-obsidian placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-electric-blue focus:bg-white transition"
              />
            </div>
            <select id="hub-promo-status-filter" class="px-3 py-2.5 bg-slate-surface border border-slate-border rounded-lg text-xs font-semibold text-gray-700 outline-none focus:ring-2 focus:ring-electric-blue cursor-pointer">
              <option value="">Todas las promociones</option>
              <option value="active">Activas / Vigentes</option>
              <option value="pending">Próximas</option>
              <option value="expired">Pausadas / Vencidas</option>
            </select>
          </div>

          <!-- Tabla de Promociones -->
          <div class="bg-white rounded-xl border border-slate-border shadow-sm overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left border-collapse">
                <thead>
                  <tr class="bg-slate-surface border-b border-slate-border text-[11px] font-bold text-gray-500 uppercase tracking-wider">
                    <th class="px-5 py-4 w-20 text-center">Imagen</th>
                    <th class="px-5 py-4 w-60">Promoción</th>
                    <th class="px-5 py-4 min-w-[180px]">Producto Asociado</th>
                    <th class="px-5 py-4 w-36 text-center">Descuento</th>
                    <th class="px-5 py-4 w-44">Vigencia</th>
                    <th class="px-5 py-4 text-center w-28">Estado</th>
                    <th class="px-5 py-4 text-right w-36">Acciones</th>
                  </tr>
                </thead>
                <tbody id="hub-promos-table-body" class="divide-y divide-slate-border text-sm text-deep-obsidian">
                  ${this.renderPromosRows(this.promotions)}
                </tbody>
              </table>
            </div>
          </div>

          <div id="hub-promos-pagination-container">
            ${Pagination.render({
              currentPage: this.promoPage,
              totalPages: this.promoTotalPages,
              totalItems: this.promoTotalItems,
              pageSize: this.promoPageSize,
              itemLabel: 'promociones'
            })}
          </div>
        </div>
      </div>

      <!-- Modal Rápido: Poner en Vigencia / Renovar Promoción -->
      <dialog id="modal-renew-promo" class="rounded-2xl border border-slate-border shadow-2xl p-6 max-w-md w-full backdrop:bg-slate-900/50">
        <form id="form-renew-promo" class="space-y-4">
          <div class="flex items-center justify-between border-b border-slate-border pb-3">
            <div class="flex items-center gap-2">
              <span class="material-symbols-outlined text-electric-blue text-xl">event_repeat</span>
              <h3 class="font-bold text-lg text-deep-obsidian font-display">Poner en Vigencia</h3>
            </div>
            <button type="button" id="btn-close-renew-modal" class="text-gray-400 hover:text-gray-600 p-1 rounded-full">
              <span class="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          <input type="hidden" id="renew-promo-id">

          <div class="bg-slate-surface p-3 rounded-xl border border-slate-border">
            <p class="text-[11px] font-bold text-gray-500 uppercase tracking-wider">Promoción</p>
            <p id="renew-promo-name" class="font-bold text-sm text-deep-obsidian mt-0.5">-</p>
          </div>

          <div>
            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-2">Extender Vigencia Por:</label>
            <div class="grid grid-cols-3 gap-2">
              <button type="button" data-days="15" class="renew-days-btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-border text-gray-700 hover:bg-blue-50 transition">
                +15 Días
              </button>
              <button type="button" data-days="30" class="renew-days-btn py-2 px-3 text-xs font-bold rounded-xl border-2 border-electric-blue bg-blue-50 text-electric-blue transition">
                +30 Días
              </button>
              <button type="button" data-days="60" class="renew-days-btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-border text-gray-700 hover:bg-blue-50 transition">
                +60 Días
              </button>
            </div>
          </div>

          <div>
            <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider mb-1">O Seleccionar Fecha de Fin:</label>
            <input type="datetime-local" id="renew-custom-end" class="w-full px-3 py-2 border border-slate-border rounded-xl text-xs font-medium focus:ring-2 focus:ring-electric-blue outline-none">
          </div>

          <div class="flex justify-end gap-2.5 pt-3 border-t border-slate-border">
            <button type="button" id="btn-cancel-renew" class="px-4 py-2 border border-slate-border text-gray-600 rounded-lg text-xs font-bold hover:bg-slate-surface transition">
              Cancelar
            </button>
            <button type="submit" class="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm">
              <span class="material-symbols-outlined text-sm">check_circle</span>
              Activar en Vigencia
            </button>
          </div>
        </form>
      </dialog>

      <!-- Modal Detalle / Ver Combo -->
      <dialog id="modal-view-combo" class="rounded-2xl border border-slate-border shadow-2xl p-6 max-w-2xl w-full backdrop:bg-slate-900/50">
        <div class="space-y-5">
          <div class="flex items-center justify-between border-b border-slate-border pb-3">
            <div class="flex items-center gap-2">
              <span class="material-symbols-outlined text-electric-blue text-2xl">package_2</span>
              <div>
                <h3 class="font-bold text-lg text-deep-obsidian font-display" id="view-combo-name">Detalle del Combo</h3>
                <span class="text-xs font-mono font-bold text-gray-500" id="view-combo-sku">CMB-00</span>
              </div>
            </div>
            <button type="button" id="btn-close-view-combo" class="text-gray-400 hover:text-gray-600 p-1 rounded-full">
              <span class="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          <div class="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
            <div class="md:col-span-5 space-y-3">
              <img id="view-combo-image" src="" alt="Combo" class="w-full h-48 object-cover rounded-xl border border-slate-border shadow-sm">
              <div class="bg-slate-surface p-3.5 rounded-xl border border-slate-border space-y-1">
                <span class="text-[10px] font-bold text-gray-500 uppercase tracking-wider">Precio Fijo del Combo</span>
                <p class="text-2xl font-mono font-bold text-emerald-600" id="view-combo-price">$0 USD</p>
                <p class="text-[11px] text-gray-400">Precio cerrado por paquete</p>
              </div>
              <div class="bg-blue-50/50 p-3 rounded-xl border border-blue-100">
                <span class="text-[10px] font-bold text-electric-blue uppercase tracking-wider">Descripción</span>
                <p class="text-xs text-gray-700 mt-1 leading-relaxed break-words whitespace-normal max-h-28 overflow-y-auto pr-1" id="view-combo-description">-</p>
              </div>
            </div>

            <div class="md:col-span-7 space-y-3">
              <div class="flex items-center justify-between">
                <h4 class="text-xs font-bold text-gray-700 uppercase tracking-wider">Productos Incluidos</h4>
                <span class="text-xs font-semibold text-gray-500" id="view-combo-items-count">0 artículos</span>
              </div>
              <div class="max-h-60 overflow-y-auto divide-y divide-slate-border border border-slate-border rounded-xl bg-slate-surface/40 p-2 space-y-1 custom-scrollbar" id="view-combo-items-list">
                <!-- Inyectado dinámicamente -->
              </div>
              <div class="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-xs text-emerald-800 space-y-1" id="view-combo-savings-box">
                <!-- Ahorro inyectado dinámicamente -->
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2.5 pt-3 border-t border-slate-border">
            <button type="button" id="btn-cancel-view-combo" class="px-4 py-2 border border-slate-border text-gray-600 rounded-lg text-xs font-bold hover:bg-slate-surface transition">
              Cerrar
            </button>
            <a id="btn-edit-from-view-combo" href="#" class="px-4 py-2 bg-electric-blue hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm">
              <span class="material-symbols-outlined text-sm">edit</span>
              Editar Este Combo
            </a>
          </div>
        </div>
      </dialog>

      <!-- Modal Detalle / Ver Promoción -->
      <dialog id="modal-view-promo" class="rounded-2xl border border-slate-border shadow-2xl p-6 max-w-lg w-full backdrop:bg-slate-900/50">
        <div class="space-y-5">
          <div class="flex items-center justify-between border-b border-slate-border pb-3">
            <div class="flex items-center gap-2">
              <span class="material-symbols-outlined text-electric-blue text-2xl">sell</span>
              <div>
                <h3 class="font-bold text-lg text-deep-obsidian font-display" id="view-promo-name">Detalle de Promoción</h3>
                <span class="text-xs font-semibold text-gray-500" id="view-promo-status-badge">Activa</span>
              </div>
            </div>
            <button type="button" id="btn-close-view-promo" class="text-gray-400 hover:text-gray-600 p-1 rounded-full">
              <span class="material-symbols-outlined text-lg">close</span>
            </button>
          </div>

          <div class="space-y-4">
            <div class="flex items-center gap-4 bg-slate-surface p-3.5 rounded-xl border border-slate-border">
              <img id="view-promo-image" src="" alt="Promoción" class="w-16 h-16 object-cover rounded-xl border border-slate-border flex-shrink-0">
              <div class="min-w-0 flex-1 space-y-1">
                <span class="text-[10px] font-bold uppercase tracking-wider text-gray-500">Producto Destacado</span>
                <p class="font-bold text-sm text-deep-obsidian truncate" id="view-promo-product-name">-</p>
                <p class="text-xs text-gray-500" id="view-promo-product-sku">-</p>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
              <div class="bg-purple-50 p-3 rounded-xl border border-purple-200">
                <span class="text-[10px] font-bold text-purple-700 uppercase tracking-wider">Descuento Aplicado</span>
                <p class="text-xl font-mono font-bold text-purple-800 mt-0.5" id="view-promo-discount-val">0% OFF</p>
                <p class="text-[11px] text-purple-600" id="view-promo-discount-type">Porcentual</p>
              </div>

              <div class="bg-emerald-50 p-3 rounded-xl border border-emerald-200">
                <span class="text-[10px] font-bold text-emerald-700 uppercase tracking-wider">Precio Final Estimado</span>
                <p class="text-xl font-mono font-bold text-emerald-800 mt-0.5" id="view-promo-final-price">$0 USD</p>
                <p class="text-[11px] text-emerald-600">Precio con descuento</p>
              </div>
            </div>

            <div class="bg-slate-surface p-3 rounded-xl border border-slate-border space-y-1.5 text-xs text-gray-700">
              <div class="flex items-center justify-between">
                <span class="text-gray-500">Vigencia:</span>
                <span class="font-bold text-deep-obsidian" id="view-promo-dates">-</span>
              </div>
              <div class="flex items-center justify-between">
                <span class="text-gray-500">Estado de Catálogo:</span>
                <span class="font-bold" id="view-promo-active-label">Vigente</span>
              </div>
              <div class="pt-1 border-t border-slate-border text-gray-600 italic" id="view-promo-description">
                -
              </div>
            </div>
          </div>

          <div class="flex justify-end gap-2.5 pt-3 border-t border-slate-border">
            <button type="button" id="btn-cancel-view-promo" class="px-4 py-2 border border-slate-border text-gray-600 rounded-lg text-xs font-bold hover:bg-slate-surface transition">
              Cerrar
            </button>
            <a id="btn-edit-from-view-promo" href="#" class="px-4 py-2 bg-electric-blue hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition flex items-center gap-1.5 shadow-sm">
              <span class="material-symbols-outlined text-sm">edit</span>
              Editar Esta Promoción
            </a>
          </div>
        </div>
      </dialog>
    `;
  },

  renderCombosRows(combos) {
    if (!combos || combos.length === 0) {
      return `
        <tr>
          <td colspan="5" class="px-6 py-12 text-center text-gray-500">
            <span class="material-symbols-outlined text-4xl text-gray-300 block mb-2">search_off</span>
            <p class="font-bold text-sm text-gray-700">No se encontraron combos</p>
            <p class="text-xs text-gray-400 mt-1">Intente con otro término o cree un nuevo combo.</p>
          </td>
        </tr>
      `;
    }

    return combos.map(combo => {
      const imgUrl = combo.image_url || combo.image || 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=200';
      const sku = combo.sku || `CMB-${String(combo.id).padStart(2, '0')}`;
      const items = combo.items || [];
      const fixedPrice = Number(combo.fixed_price_usd || combo.price || 0);

      const itemsBadgesHtml = items.map(item => {
        const prod = item.product || {};
        const pName = prod.name || 'Producto';
        const pSku = prod.sku || `SKU-${prod.id || 'N/A'}`;
        const qty = item.quantity || 1;

        return `
          <div class="inline-flex items-center gap-1.5 px-2 py-1 bg-slate-surface border border-slate-border rounded-lg text-xs hover:border-blue-300 transition" title="${pName}">
            <span class="w-4 h-4 rounded bg-blue-100 text-electric-blue text-[10px] font-bold flex items-center justify-center flex-shrink-0">
              ${qty}x
            </span>
            <span class="font-medium text-deep-obsidian truncate max-w-[150px] text-[11px]">${pName}</span>
            <span class="text-[10px] text-gray-400 font-mono font-semibold">(${pSku})</span>
          </div>
        `;
      }).join('');

      return `
        <tr class="hover:bg-slate-surface/40 transition">
          <td class="px-5 py-4">
            <div class="flex items-start gap-3">
              <img src="${imgUrl}" alt="${combo.name}" class="w-14 h-14 object-cover rounded-xl border border-slate-border flex-shrink-0" />
              <div class="space-y-1 min-w-0">
                <span class="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-gray-100 text-gray-700 border border-gray-200">
                  ${sku}
                </span>
                <p class="font-bold text-deep-obsidian text-sm leading-tight truncate">${combo.name}</p>
                <p class="text-xs text-gray-500 line-clamp-1" title="${combo.description || ''}">${String(combo.description || 'Paquete promocional').slice(0, 80)}${String(combo.description || '').length > 80 ? '...' : ''}</p>
              </div>
            </div>
          </td>
          <td class="px-5 py-4">
            <div class="flex flex-wrap items-center gap-1.5 max-w-xl">
              ${itemsBadgesHtml || '<span class="text-xs text-gray-400">Sin productos vinculados</span>'}
            </div>
          </td>
          <td class="px-5 py-4 whitespace-nowrap text-center">
            <span class="inline-flex items-center gap-1 font-mono font-bold text-sm text-emerald-600 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
              $${fixedPrice.toLocaleString()} USD
            </span>
          </td>
          <td class="px-5 py-4 whitespace-nowrap text-center">
            <div class="flex flex-col items-center gap-1">
              <label class="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  data-action="toggle-hub-combo-status" 
                  data-id="${combo.id}" 
                  class="sr-only peer" 
                  ${combo.is_active ? 'checked' : ''}
                />
                <div class="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
              <span class="text-[10px] font-bold ${combo.is_active ? 'text-emerald-700' : 'text-gray-400'}">
                ${combo.is_active ? 'Activo' : 'Pausado'}
              </span>
            </div>
          </td>
          <td class="px-5 py-4 whitespace-nowrap text-right">
            <div class="flex items-center justify-end gap-1">
              <button data-action="view-hub-combo" data-id="${combo.id}" class="p-1.5 text-gray-500 hover:text-electric-blue hover:bg-blue-50 rounded-lg transition" title="Ver detalles del combo">
                <span class="material-symbols-outlined text-lg">visibility</span>
              </button>
              <a href="#/combos/edit/${combo.id}" class="p-1.5 text-gray-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition" title="Editar combo">
                <span class="material-symbols-outlined text-lg">edit</span>
              </a>
              <button data-action="delete-hub-combo" data-id="${combo.id}" class="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition" title="Eliminar combo">
                <span class="material-symbols-outlined text-lg">delete</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },

  renderPromosRows(promotions) {
    if (!promotions || promotions.length === 0) {
      return `
        <tr>
          <td colspan="7" class="px-6 py-12 text-center text-gray-500">
            <span class="material-symbols-outlined text-4xl text-gray-300 block mb-2">sell</span>
            <p class="font-bold text-sm text-gray-700">No hay promociones registradas</p>
            <p class="text-xs text-gray-400 mt-1">Cree una nueva promoción para destacar productos individuales.</p>
          </td>
        </tr>
      `;
    }

    const now = new Date();

    return promotions.map(promo => {
      const prodName = promo.product?.name || promo.product_name || 'Producto en promoción';
      const promoImg = promo.image || promo.image_url || promo.product?.image || 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=200';
      const start = promo.start_date ? new Date(promo.start_date) : null;
      const end = promo.end_date ? new Date(promo.end_date) : null;

      const isExpired = end && now > end;
      const isPending = start && now < start;

      let vigenciaBadge = `<span class="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">Vigente</span>`;
      if (isExpired) {
        vigenciaBadge = `<span class="text-xs font-semibold text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-200">Vencida</span>`;
      } else if (isPending) {
        vigenciaBadge = `<span class="text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">Próxima</span>`;
      } else if (!promo.is_active) {
        vigenciaBadge = `<span class="text-xs font-semibold text-gray-600 bg-gray-100 px-2 py-0.5 rounded border border-gray-200">Pausada</span>`;
      }

      const startStr = start ? start.toLocaleDateString() : '-';
      const endStr = end ? end.toLocaleDateString() : '-';

      const isFixed = promo.discount_type === 'fixed';
      const discountText = isFixed 
        ? `-$${Number(promo.discount_value || 0).toLocaleString()} USD` 
        : `${promo.discount_value || promo.discount_percentage || 0}% OFF`;

      return `
        <tr class="hover:bg-slate-surface/40 transition">
          <!-- 1. Imagen -->
          <td class="px-5 py-4 whitespace-nowrap text-center">
            <img 
              src="${promoImg}" 
              alt="${promo.name}" 
              class="w-12 h-12 object-cover rounded-xl border border-slate-border mx-auto shadow-xs" 
              onerror="this.src='https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=200'" 
            />
          </td>

          <!-- 2. Promoción -->
          <td class="px-5 py-4">
            <div class="space-y-0.5">
              <p class="font-bold text-deep-obsidian text-sm">${promo.name}</p>
              <p class="text-xs text-gray-500 line-clamp-1" title="${promo.description || ''}">${String(promo.description || 'Promoción especial').slice(0, 80)}${String(promo.description || '').length > 80 ? '...' : ''}</p>
            </div>
          </td>

          <!-- 3. Producto Asociado -->
          <td class="px-5 py-4 font-semibold text-gray-800 text-xs">
            ${prodName}
          </td>

          <!-- 4. Descuento -->
          <td class="px-5 py-4 whitespace-nowrap text-center">
            <span class="inline-flex items-center gap-1 text-xs font-bold ${isFixed ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : 'bg-purple-50 text-purple-700 border-purple-200'} px-2.5 py-1 rounded-lg border font-mono">
              ${discountText}
            </span>
          </td>

          <!-- 5. Vigencia -->
          <td class="px-5 py-4 whitespace-nowrap">
            <div class="space-y-1">
              <div class="flex items-center gap-1.5 text-xs text-gray-700">
                <span class="material-symbols-outlined text-sm text-gray-400">calendar_today</span>
                <span>${startStr} → ${endStr}</span>
              </div>
              <div>${vigenciaBadge}</div>
            </div>
          </td>

          <!-- 6. Estado (Pausar / Activar Switch Toggle) -->
          <td class="px-5 py-4 whitespace-nowrap text-center">
            <div class="flex flex-col items-center gap-1">
              <label class="relative inline-flex items-center cursor-pointer">
                <input 
                  type="checkbox" 
                  data-action="toggle-hub-promo-status" 
                  data-id="${promo.id}" 
                  class="sr-only peer" 
                  ${promo.is_active ? 'checked' : ''}
                />
                <div class="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-500"></div>
              </label>
              <span class="text-[10px] font-bold ${promo.is_active ? 'text-emerald-700' : 'text-gray-400'}">
                ${promo.is_active ? 'Activa' : 'Pausada'}
              </span>
            </div>
          </td>

          <!-- 7. Acciones (Ver / Editar / Vigencia / Eliminar) -->
          <td class="px-5 py-4 whitespace-nowrap text-right">
            <div class="flex items-center justify-end gap-1">
              <!-- Botón Ver Promoción -->
              <button 
                data-action="view-hub-promo" 
                data-id="${promo.id}" 
                class="p-1.5 text-gray-500 hover:text-electric-blue hover:bg-blue-50 rounded-lg transition" 
                title="Ver detalles de la promoción"
              >
                <span class="material-symbols-outlined text-lg">visibility</span>
              </button>

              <!-- Botón Editar Promoción -->
              <a 
                href="#/promotions/edit/${promo.id}" 
                class="p-1.5 text-gray-500 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition" 
                title="Editar promoción"
              >
                <span class="material-symbols-outlined text-lg">edit</span>
              </a>

              <!-- Botón Poner en Vigencia / Renovar -->
              <button 
                data-action="renew-hub-promo" 
                data-id="${promo.id}" 
                data-name="${promo.name}" 
                class="px-2 py-1 text-xs font-bold text-electric-blue bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200 transition flex items-center gap-1" 
                title="Poner en vigencia / Extender fecha"
              >
                <span class="material-symbols-outlined text-sm">event_repeat</span>
                <span>Vigencia</span>
              </button>

              <!-- Botón Eliminar -->
              <button 
                data-action="delete-hub-promo" 
                data-id="${promo.id}" 
                class="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition" 
                title="Eliminar promoción"
              >
                <span class="material-symbols-outlined text-lg">delete</span>
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  },

  async refreshCombos(page = this.comboPage) {
    const tableBody = document.getElementById('hub-combos-table-body');
    const countLabel = document.getElementById('hub-combos-count');
    const paginationContainer = document.getElementById('hub-combos-pagination-container');

    try {
      await this.fetchCombosPage(page);
    } catch (err) {
      console.error('[PromotionsHubView] Error cargando combos:', err);
      Toast.show('Error al cargar combos del servidor', 'error');
      return;
    }

    if (countLabel) countLabel.textContent = `Mostrando ${this.combos.length} de ${this.comboTotalItems} combos`;
    if (tableBody) tableBody.innerHTML = this.renderCombosRows(this.combos);

    const kpiActiveCombos = document.getElementById('kpi-hub-active-combos');
    if (kpiActiveCombos) kpiActiveCombos.textContent = String(this.comboActiveCount);
    const btnAll = document.querySelector('.combo-subtab[data-combo-tab="all"]');
    const btnActive = document.querySelector('.combo-subtab[data-combo-tab="active"]');
    const btnPaused = document.querySelector('.combo-subtab[data-combo-tab="paused"]');
    if (btnAll) btnAll.textContent = `TODOS (${this.comboAllCount})`;
    if (btnActive) btnActive.textContent = `COMBOS ACTIVOS (${this.comboActiveCount})`;
    if (btnPaused) btnPaused.textContent = `PAUSADOS (${this.comboPausedCount})`;
    const tabBtnCombosSpan = document.querySelector('#tab-btn-combos span:last-child');
    if (tabBtnCombosSpan) tabBtnCombosSpan.textContent = `Paquetes & Combos (${this.comboAllCount})`;

    if (paginationContainer) {
      paginationContainer.innerHTML = Pagination.render({
        currentPage: this.comboPage,
        totalPages: this.comboTotalPages,
        totalItems: this.comboTotalItems,
        pageSize: this.comboPageSize,
        itemLabel: 'combos'
      });
      this.bindCombosPagination();
    }
  },

  async refreshPromos(page = this.promoPage) {
    const tableBody = document.getElementById('hub-promos-table-body');
    const paginationContainer = document.getElementById('hub-promos-pagination-container');

    try {
      await this.fetchPromosPage(page);
    } catch (err) {
      console.error('[PromotionsHubView] Error cargando promociones:', err);
      Toast.show('Error al cargar promociones del servidor', 'error');
      return;
    }

    if (tableBody) tableBody.innerHTML = this.renderPromosRows(this.promotions);
    if (paginationContainer) {
      paginationContainer.innerHTML = Pagination.render({
        currentPage: this.promoPage,
        totalPages: this.promoTotalPages,
        totalItems: this.promoTotalItems,
        pageSize: this.promoPageSize,
        itemLabel: 'promociones'
      });
      this.bindPromosPagination();
    }
  },

  bindCombosPagination() {
    const container = document.getElementById('hub-combos-pagination-container');
    Pagination.bind(container, {
      currentPage: this.comboPage,
      onPageChange: (targetPage) => {
        this.refreshCombos(targetPage);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      onPageSizeChange: (nextSize) => {
        this.comboPageSize = nextSize;
        this.refreshCombos(1);
      }
    });
  },

  bindPromosPagination() {
    const container = document.getElementById('hub-promos-pagination-container');
    Pagination.bind(container, {
      currentPage: this.promoPage,
      onPageChange: (targetPage) => {
        this.refreshPromos(targetPage);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      },
      onPageSizeChange: (nextSize) => {
        this.promoPageSize = nextSize;
        this.refreshPromos(1);
      }
    });
  },

  filterCombos() {
    this.refreshCombos(1);
  },

  filterPromos() {
    this.refreshPromos(1);
  },

  bindEvents(initialTab = null) {
    if (initialTab) {
      this.activeMainTab = initialTab === 'promotions' ? 'promotions' : 'combos';
    }

    // 1. Selector de Pestaña Principal (Combos vs Promociones)
    const btnTabCombos = document.getElementById('tab-btn-combos');
    const btnTabPromos = document.getElementById('tab-btn-promos');
    const sectionCombos = document.getElementById('hub-combos-section');
    const sectionPromos = document.getElementById('hub-promos-section');

    const updateTabUI = (tab) => {
      this.activeMainTab = tab;
      if (tab === 'promotions') {
        btnTabPromos?.classList.add('border-electric-blue', 'text-electric-blue', 'bg-blue-50/50', 'rounded-t-xl');
        btnTabPromos?.classList.remove('border-transparent', 'text-gray-500');
        btnTabCombos?.classList.remove('border-electric-blue', 'text-electric-blue', 'bg-blue-50/50', 'rounded-t-xl');
        btnTabCombos?.classList.add('border-transparent', 'text-gray-500');

        sectionPromos?.classList.remove('hidden');
        sectionCombos?.classList.add('hidden');
      } else {
        btnTabCombos?.classList.add('border-electric-blue', 'text-electric-blue', 'bg-blue-50/50', 'rounded-t-xl');
        btnTabCombos?.classList.remove('border-transparent', 'text-gray-500');
        btnTabPromos?.classList.remove('border-electric-blue', 'text-electric-blue', 'bg-blue-50/50', 'rounded-t-xl');
        btnTabPromos?.classList.add('border-transparent', 'text-gray-500');

        sectionCombos?.classList.remove('hidden');
        sectionPromos?.classList.add('hidden');
      }
    };

    if (initialTab) {
      updateTabUI(this.activeMainTab);
    }

    btnTabCombos?.addEventListener('click', () => updateTabUI('combos'));
    btnTabPromos?.addEventListener('click', () => updateTabUI('promotions'));

    // 2. Buscador y Subpestañas de Combos
    const comboSearch = document.getElementById('hub-combo-search');
    comboSearch?.addEventListener('input', () => {
      this.comboSearchQuery = comboSearch.value.trim();
      clearTimeout(this.comboDebounceTimer);
      this.comboDebounceTimer = setTimeout(() => this.refreshCombos(1), 300);
    });

    document.querySelectorAll('.combo-subtab').forEach(btn => {
      btn.addEventListener('click', (e) => {
        this.comboTab = e.currentTarget.dataset.comboTab;
        document.querySelectorAll('.combo-subtab').forEach(b => {
          b.classList.remove('bg-deep-obsidian', 'text-white', 'font-bold');
          b.classList.add('bg-slate-surface', 'text-gray-600', 'font-semibold');
        });
        e.currentTarget.classList.remove('bg-slate-surface', 'text-gray-600');
        e.currentTarget.classList.add('bg-deep-obsidian', 'text-white', 'font-bold');
        this.refreshCombos(1);
      });
    });

    // 3. Buscador y Filtro de Promociones
    const promoSearch = document.getElementById('hub-promo-search');
    promoSearch?.addEventListener('input', () => {
      this.promoSearchQuery = promoSearch.value.trim();
      clearTimeout(this.promoDebounceTimer);
      this.promoDebounceTimer = setTimeout(() => this.refreshPromos(1), 300);
    });
    document.getElementById('hub-promo-status-filter')?.addEventListener('change', (e) => {
      this.promoStatusFilter = e.target.value;
      this.refreshPromos(1);
    });

    this.bindCombosPagination();
    this.bindPromosPagination();

    // Manejo de Modales (debe re-enlazarse en cada render porque innerHTML reemplaza los <dialog>)
    const modalRenew = document.getElementById('modal-renew-promo');
    const btnCloseRenew = document.getElementById('btn-close-renew-modal');
    const btnCancelRenew = document.getElementById('btn-cancel-renew');
    const formRenew = document.getElementById('form-renew-promo');

    btnCloseRenew?.addEventListener('click', () => modalRenew?.close());
    btnCancelRenew?.addEventListener('click', () => modalRenew?.close());
    modalRenew?.addEventListener('click', (e) => {
      if (e.target === modalRenew) modalRenew.close();
    });

    const modalViewCombo = document.getElementById('modal-view-combo');
    document.getElementById('btn-close-view-combo')?.addEventListener('click', () => modalViewCombo?.close());
    document.getElementById('btn-cancel-view-combo')?.addEventListener('click', () => modalViewCombo?.close());
    document.getElementById('btn-edit-from-view-combo')?.addEventListener('click', () => modalViewCombo?.close());
    modalViewCombo?.addEventListener('click', (e) => {
      if (e.target === modalViewCombo) modalViewCombo.close();
    });

    const modalViewPromo = document.getElementById('modal-view-promo');
    document.getElementById('btn-close-view-promo')?.addEventListener('click', () => modalViewPromo?.close());
    document.getElementById('btn-cancel-view-promo')?.addEventListener('click', () => modalViewPromo?.close());
    document.getElementById('btn-edit-from-view-promo')?.addEventListener('click', () => modalViewPromo?.close());
    modalViewPromo?.addEventListener('click', (e) => {
      if (e.target === modalViewPromo) modalViewPromo.close();
    });

    document.querySelectorAll('.renew-days-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        this.selectedDaysToRenew = Number(e.currentTarget.dataset.days);
        this.updateRenewModalState();
      });
    });

    formRenew?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('renew-promo-id')?.value;
      const customEnd = document.getElementById('renew-custom-end')?.value;

      try {
        await PromotionService.renewPromotion(id, this.selectedDaysToRenew, customEnd || null);
        Toast.show('Promoción reactivada y puesta en vigencia', 'success');
        modalRenew?.close();

        const refreshed = await PromotionService.list();
        this.allPromotions = refreshed.results || [];
        this.filterPromos();
      } catch (err) {
        console.error(err);
        Toast.show('Error al poner en vigencia la promoción', 'error');
      }
    });

    // 4. Listeners delegados en document (se enlazan una sola vez)
    if (this.documentEventsBound) return;
    this.documentEventsBound = true;

    document.addEventListener('change', async (e) => {
      const toggleCombo = e.target.closest('[data-action="toggle-hub-combo-status"]');
      if (toggleCombo) {
        const id = toggleCombo.dataset.id;
        const newStatus = toggleCombo.checked;
        try {
          await ComboService.toggleActive(id, newStatus);
          Toast.show(`Combo ${newStatus ? 'activado' : 'pausado'} con éxito`, 'success');
          const c = this.allCombos.find(item => item.id == id);
          if (c) c.is_active = newStatus;
          this.filterCombos();
        } catch (err) {
          console.error(err);
          toggleCombo.checked = !newStatus;
          Toast.show('Error al cambiar estado del combo', 'error');
        }
        return;
      }

      // Toggle Estado Promoción (Pausar / Activar)
      const togglePromo = e.target.closest('[data-action="toggle-hub-promo-status"]');
      if (togglePromo) {
        const id = togglePromo.dataset.id;
        const newStatus = togglePromo.checked;
        try {
          await PromotionService.toggleActive(id, newStatus);
          Toast.show(`Promoción ${newStatus ? 'activada' : 'pausada'} con éxito`, 'success');
          const p = this.allPromotions.find(item => item.id == id);
          if (p) p.is_active = newStatus;

          const activeCount = this.allPromotions.filter(item => item.is_active).length;
          const kpiActive = document.getElementById('kpi-hub-active-promos');
          if (kpiActive) kpiActive.textContent = activeCount;

          this.filterPromos();
        } catch (err) {
          console.error(err);
          togglePromo.checked = !newStatus;
          Toast.show('Error al cambiar estado de la promoción', 'error');
        }
      }
    });

    // 5. Acciones de Tabla: Ver y Eliminar
    document.addEventListener('click', async (e) => {
      // Ver Combo
      const btnViewCombo = e.target.closest('[data-action="view-hub-combo"]');
      if (btnViewCombo) {
        const id = btnViewCombo.dataset.id;
        const combo = this.allCombos.find(c => c.id == id);
        if (combo) this.openComboDetailModal(combo);
        return;
      }

      // Ver Promoción
      const btnViewPromo = e.target.closest('[data-action="view-hub-promo"]');
      if (btnViewPromo) {
        const id = btnViewPromo.dataset.id;
        const promo = this.allPromotions.find(p => p.id == id);
        if (promo) this.openPromoDetailModal(promo);
        return;
      }

      const btnDelCombo = e.target.closest('[data-action="delete-hub-combo"]');
      if (btnDelCombo) {
        if (this.processingDelete) return;
        this.processingDelete = true;
        const id = btnDelCombo.dataset.id;
        const confirmed = await ConfirmDialog.show({
          title: 'Eliminar Combo',
          message: '¿Está seguro de eliminar este combo promocional?',
          confirmText: 'Eliminar',
          cancelText: 'Cancelar',
          type: 'danger'
        });
        if (confirmed) {
          try {
            await ComboService.delete(id);
            Toast.show('Combo eliminado con éxito', 'success');
            this.allCombos = this.allCombos.filter(c => c.id != id);
            this.filterCombos();
          } catch (err) {
            console.error(err);
            Toast.show('Error al eliminar combo', 'error');
          }
        }
        this.processingDelete = false;
        return;
      }

      // 6. Eliminar Promoción
      const btnDelPromo = e.target.closest('[data-action="delete-hub-promo"]');
      if (btnDelPromo) {
        if (this.processingDelete) return;
        this.processingDelete = true;
        const id = btnDelPromo.dataset.id;
        const confirmed = await ConfirmDialog.show({
          title: 'Eliminar Promoción',
          message: '¿Está seguro de eliminar esta promoción? Dejará de estar vigente en el catálogo.',
          confirmText: 'Eliminar',
          cancelText: 'Cancelar',
          type: 'danger'
        });
        if (confirmed) {
          try {
            await PromotionService.delete(id);
            Toast.show('Promoción eliminada con éxito', 'success');
            this.allPromotions = this.allPromotions.filter(p => p.id != id);
            this.filterPromos();
          } catch (err) {
            console.error(err);
            Toast.show('Error al eliminar promoción', 'error');
          }
        }
        this.processingDelete = false;
        return;
      }

      // 7. Abrir Modal de Poner en Vigencia / Renovar
      const btnRenew = e.target.closest('[data-action="renew-hub-promo"]');
      if (btnRenew) {
        const id = btnRenew.dataset.id;
        const name = btnRenew.dataset.name;
        const modal = document.getElementById('modal-renew-promo');
        if (modal) {
          document.getElementById('renew-promo-id').value = id;
          document.getElementById('renew-promo-name').textContent = name;
          this.selectedDaysToRenew = 30;
          this.updateRenewModalState();
          modal.showModal();
        }
      }
    });
  },

  updateRenewModalState() {
    document.querySelectorAll('.renew-days-btn').forEach(b => {
      const days = Number(b.dataset.days);
      if (days === this.selectedDaysToRenew) {
        b.className = 'renew-days-btn py-2 px-3 text-xs font-bold rounded-xl border-2 border-electric-blue bg-blue-50 text-electric-blue transition';
      } else {
        b.className = 'renew-days-btn py-2 px-3 text-xs font-bold rounded-xl border border-slate-border text-gray-700 hover:bg-blue-50 transition';
      }
    });

    const customInput = document.getElementById('renew-custom-end');
    if (customInput) {
      const future = new Date(Date.now() + this.selectedDaysToRenew * 86400000);
      const pad = (n) => String(n).padStart(2, '0');
      customInput.value = `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
    }
  },

  openComboDetailModal(combo) {
    const modal = document.getElementById('modal-view-combo');
    if (!modal) return;

    const sku = combo.sku || `CMB-${String(combo.id).padStart(2, '0')}`;
    const fixedPrice = Number(combo.fixed_price_usd || combo.price || 0);
    const imgUrl = combo.image_url || combo.image || 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=600';
    const items = combo.items || [];

    const nameEl = document.getElementById('view-combo-name');
    const skuEl = document.getElementById('view-combo-sku');
    const imgEl = document.getElementById('view-combo-image');
    const priceEl = document.getElementById('view-combo-price');
    const descEl = document.getElementById('view-combo-description');
    const countEl = document.getElementById('view-combo-items-count');

    if (nameEl) nameEl.textContent = combo.name;
    if (skuEl) skuEl.textContent = sku;
    if (imgEl) imgEl.src = imgUrl;
    if (priceEl) priceEl.textContent = `$${fixedPrice.toLocaleString()} USD`;
    if (descEl) descEl.textContent = combo.description || 'Sin descripción detallada';
    const allItems = combo.items || [];
    if (countEl) countEl.textContent = `${allItems.length} ${allItems.length === 1 ? 'artículo' : 'artículos'}${allItems.length > items.length ? ` (mostrando ${items.length})` : ''}`;

    let totalRetail = 0;
    const itemsListEl = document.getElementById('view-combo-items-list');
    if (itemsListEl) {
      if (items.length === 0) {
        itemsListEl.innerHTML = '<p class="text-xs text-gray-400 py-3 text-center">No hay productos asociados a este combo</p>';
      } else {
        itemsListEl.innerHTML = items.map(item => {
          const prod = item.product || {};
          const pName = prod.name || 'Producto';
          const pSku = prod.sku || `SKU-${prod.id || 'N/A'}`;
          const pPrice = Number(prod.price_usd || prod.price || 0);
          const qty = item.quantity || 1;
          const subtotal = pPrice * qty;
          totalRetail += subtotal;

          return `
            <div class="p-2 flex items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2 min-w-0">
                <span class="w-5 h-5 rounded bg-blue-100 text-electric-blue text-[11px] font-bold flex items-center justify-center flex-shrink-0">
                  ${qty}x
                </span>
                <div class="min-w-0">
                  <p class="font-bold text-deep-obsidian truncate">${pName}</p>
                  <p class="text-[10px] text-gray-400 font-mono">${pSku}</p>
                </div>
              </div>
              <div class="text-right flex-shrink-0">
                <span class="font-mono font-bold text-gray-700">$${subtotal.toLocaleString()} USD</span>
                <span class="block text-[10px] text-gray-400">($${pPrice.toLocaleString()} c/u)</span>
              </div>
            </div>
          `;
        }).join('');
      }
    }

    const savingsBox = document.getElementById('view-combo-savings-box');
    if (savingsBox) {
      const savings = Math.max(0, totalRetail - fixedPrice);
      const savingsPct = totalRetail > 0 ? Math.round((savings / totalRetail) * 100) : 0;
      savingsBox.innerHTML = `
        <div class="flex justify-between items-center font-bold">
          <span>Suma individual productos:</span>
          <span class="font-mono text-gray-600 line-through">$${totalRetail.toLocaleString()} USD</span>
        </div>
        <div class="flex justify-between items-center font-bold">
          <span>Precio Fijo Combo:</span>
          <span class="font-mono text-emerald-700 text-sm">$${fixedPrice.toLocaleString()} USD</span>
        </div>
        <div class="flex justify-between items-center text-[11px] text-emerald-800 font-semibold pt-1 border-t border-emerald-300">
          <span>Ahorro del cliente:</span>
          <span class="font-mono font-bold">$${savings.toLocaleString()} USD (${savingsPct}% OFF)</span>
        </div>
      `;
    }

    const editBtn = document.getElementById('btn-edit-from-view-combo');
    if (editBtn) editBtn.href = `#/combos/edit/${combo.id}`;

    modal.showModal();
  },

  openPromoDetailModal(promo) {
    const modal = document.getElementById('modal-view-promo');
    if (!modal) return;

    const prod = promo.product || {};
    const prodName = prod.name || promo.product_name || 'Producto en promoción';
    const prodSku = prod.sku || 'SKU-N/A';
    const prodPrice = Number(prod.price_usd || (prod.original_price ? Number(prod.original_price) : (prod.price ? Number(prod.price) / 4200 : 0)));
    const promoImg = promo.image || promo.image_url || prod.image || 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?auto=format&fit=crop&q=80&w=600';

    const isFixed = promo.discount_type === 'fixed';
    const discountVal = Number(promo.discount_value || promo.discount_percentage || 0);
    let finalPrice = prodPrice;
    if (isFixed) {
      finalPrice = Math.max(0, prodPrice - discountVal);
    } else {
      finalPrice = Math.max(0, prodPrice * (1 - (discountVal / 100)));
    }

    const start = promo.start_date ? new Date(promo.start_date).toLocaleDateString() : 'Inmediata';
    const end = promo.end_date ? new Date(promo.end_date).toLocaleDateString() : 'Por tiempo limitado';

    const nameEl = document.getElementById('view-promo-name');
    const badgeEl = document.getElementById('view-promo-status-badge');
    const imgEl = document.getElementById('view-promo-image');
    const prodNameEl = document.getElementById('view-promo-product-name');
    const prodSkuEl = document.getElementById('view-promo-product-sku');
    const discValEl = document.getElementById('view-promo-discount-val');
    const discTypeEl = document.getElementById('view-promo-discount-type');
    const finalPriceEl = document.getElementById('view-promo-final-price');
    const datesEl = document.getElementById('view-promo-dates');
    const activeLabelEl = document.getElementById('view-promo-active-label');
    const descEl = document.getElementById('view-promo-description');

    if (nameEl) nameEl.textContent = promo.name;
    if (badgeEl) badgeEl.textContent = promo.is_active ? 'Activa / Visible' : 'Pausada';
    if (imgEl) imgEl.src = promoImg;
    if (prodNameEl) prodNameEl.textContent = prodName;
    if (prodSkuEl) prodSkuEl.textContent = `${prodSku} · Precio regular: $${prodPrice.toLocaleString()} USD`;

    if (discValEl) discValEl.textContent = isFixed ? `-$${discountVal.toLocaleString()} USD` : `${discountVal}% OFF`;
    if (discTypeEl) discTypeEl.textContent = isFixed ? 'Monto fijo en dólares' : 'Descuento porcentual';
    if (finalPriceEl) finalPriceEl.textContent = prodPrice > 0 ? `$${finalPrice.toLocaleString()} USD` : 'A cotizar';

    if (datesEl) datesEl.textContent = `${start} → ${end}`;
    if (activeLabelEl) activeLabelEl.textContent = promo.is_active ? 'Publicada en Catálogo' : 'Oculta / Pausada';
    if (descEl) descEl.textContent = promo.description || 'Promoción especial por tiempo limitado.';

    const editBtn = document.getElementById('btn-edit-from-view-promo');
    if (editBtn) editBtn.href = `#/promotions/edit/${promo.id}`;

    modal.showModal();
  }
};
