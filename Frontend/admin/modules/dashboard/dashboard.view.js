import { DashboardService } from '../../services/dashboard.service.js';
import { Toast } from '../../components/ui/Toast.js';

export const DashboardView = {
  async render() {
    let stats = null;
    let loadError = null;

    try {
      const summaryResponse = await DashboardService.getSummary();
      stats = summaryResponse?.data || summaryResponse;
    } catch (err) {
      console.error('[DashboardView] Error al cargar resumen del backend:', err);
      loadError = err.message || 'No se pudo conectar con el servidor.';
    }

    if (loadError) {
      return `
        <div class="space-y-6">
          <div>
            <h1 class="text-2xl font-bold text-deep-obsidian font-display">Página Principal</h1>
            <p class="text-sm text-gray-500">Resumen operativo del backend.</p>
          </div>
          <div class="bg-red-50 border border-red-200 rounded-xl p-6 text-red-700">
            <div class="flex items-center gap-3">
              <span class="material-symbols-outlined">cloud_off</span>
              <div>
                <p class="font-bold">No se pudieron cargar los datos del backend</p>
                <p class="text-sm mt-1">${loadError}</p>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const top5Items = Array.isArray(stats.top_5_featured) && stats.top_5_featured.length > 0
      ? stats.top_5_featured
      : (Array.isArray(stats.top_viewed) ? stats.top_viewed.slice(0, 5) : []);

    const whatsappTop = Array.isArray(stats.whatsapp_top_consulted) ? stats.whatsapp_top_consulted : [];
    const complaintAlerts = Array.isArray(stats.complaint_alerts) ? stats.complaint_alerts : [];
    const trend = stats.traffic_trend || { growth_pct: 0, views_last_7d: 0, views_prev_7d: 0 };
    const satisfaction = stats.satisfaction_index || { percentage: 0, total_reviews: 0, positive_reviews: 0 };

    const growthPct = Number(trend.growth_pct) || 0;
    const trendColor = growthPct > 0 ? 'text-emerald-600' : (growthPct < 0 ? 'text-rose-600' : 'text-gray-500');
    const trendBg = growthPct > 0 ? 'bg-emerald-50 text-emerald-600' : (growthPct < 0 ? 'bg-rose-50 text-rose-600' : 'bg-gray-100 text-gray-500');
    const trendIcon = growthPct > 0 ? 'trending_up' : (growthPct < 0 ? 'trending_down' : 'trending_flat');
    const trendText = growthPct > 0 ? `+${growthPct}%` : `${growthPct}%`;

    const totalRevs = Number(satisfaction.total_reviews) || 0;
    const satPct = Number(satisfaction.percentage) || 0;
    let satLabel = 'Sin reseñas';
    let satBadgeClass = 'bg-gray-100 text-gray-600';
    let satValueClass = 'text-gray-500';
    if (totalRevs > 0) {
      if (satPct >= 70) {
        satLabel = 'Positivo';
        satBadgeClass = 'bg-emerald-100 text-emerald-800';
        satValueClass = 'text-emerald-600';
      } else if (satPct >= 40) {
        satLabel = 'Moderado';
        satBadgeClass = 'bg-amber-100 text-amber-800';
        satValueClass = 'text-amber-600';
      } else {
        satLabel = 'Insatisfacción';
        satBadgeClass = 'bg-rose-100 text-rose-800';
        satValueClass = 'text-rose-600';
      }
    }

    return `
      <div class="space-y-6">
        <!-- Encabezado Principal -->
        <div class="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-md border border-emerald-200">
                Panel de Control
              </span>
              <span class="text-xs text-gray-400">/</span>
              <span class="text-xs font-semibold text-gray-500">Resumen Operativo</span>
            </div>
            <h1 class="text-2xl font-bold text-deep-obsidian font-display">Página Principal</h1>
            <p class="text-sm text-gray-500">Supervisión general de la tienda, métricas clave y rendimiento del catálogo.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2.5">
            <a href="#/special-dates" class="px-3.5 py-2 bg-purple-50 text-purple-700 hover:bg-purple-100 font-bold text-xs rounded-xl border border-purple-200 transition flex items-center gap-1.5">
              <span class="material-symbols-outlined text-base">event_upcoming</span>
              Fechas Especiales & Avisos
            </a>
            <a href="#/reviews" class="px-3.5 py-2 bg-amber-50 text-amber-800 hover:bg-amber-100 font-bold text-xs rounded-xl border border-amber-200 transition flex items-center gap-1.5">
              <span class="material-symbols-outlined text-base">rate_review</span>
              Moderar Reseñas
            </a>
            <a href="#/promotions" class="px-3.5 py-2 bg-electric-blue text-white font-bold text-xs rounded-xl hover:bg-blue-700 transition flex items-center gap-1.5 shadow-sm">
              <span class="material-symbols-outlined text-base">auto_awesome_motion</span>
              Promociones & Combos
            </a>
          </div>
        </div>

        <!-- 1. Grilla de Tarjetas KPI Analíticas -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <!-- KPI 1: Total de Visualizaciones del Catálogo -->
          <div class="p-5 bg-white rounded-xl border border-slate-border shadow-sm flex items-center justify-between hover:border-blue-300 transition">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Vistas del Catálogo</p>
              <p class="text-2xl font-bold text-deep-obsidian mt-1">${Number(stats.total_views_catalog ?? 0).toLocaleString()}</p>
              <p class="text-[11px] text-gray-500 mt-0.5">Visualizaciones acumuladas</p>
            </div>
            <div class="p-3 bg-blue-50 text-electric-blue rounded-xl">
              <span class="material-symbols-outlined text-2xl">visibility</span>
            </div>
          </div>
          <!-- KPI 2: Tendencia de Tráfico Global -->
          <div class="p-5 bg-white rounded-xl border border-slate-border shadow-sm flex items-center justify-between hover:border-blue-300 transition">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Tendencia de Tráfico</p>
              <div class="flex items-baseline gap-1.5 mt-1">
                <p class="text-2xl font-bold ${trendColor}">${trendText}</p>
                <span class="text-xs font-semibold ${trendColor} flex items-center">
                  <span class="material-symbols-outlined text-sm">${trendIcon}</span>
                </span>
              </div>
              <p class="text-[11px] text-gray-500 mt-0.5">${trend.views_last_7d ?? 0} vistas últimos 7d (prev: ${trend.views_prev_7d ?? 0})</p>
            </div>
            <div class="p-3 ${trendBg} rounded-xl">
              <span class="material-symbols-outlined text-2xl">monitoring</span>
            </div>
          </div>
          <!-- KPI 3: Índice Global de Satisfacción -->
          <div class="p-5 bg-white rounded-xl border border-slate-border shadow-sm flex items-center justify-between hover:border-blue-300 transition">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Índice Satisfacción</p>
              <div class="flex items-baseline gap-2 mt-1">
                <p class="text-2xl font-bold ${satValueClass}">${totalRevs > 0 ? `${satPct}%` : 'N/A'}</p>
                <span class="text-[11px] font-bold px-1.5 py-0.5 rounded ${satBadgeClass}">${satLabel}</span>
              </div>
              <p class="text-[11px] text-gray-400 mt-0.5">${satisfaction.positive_reviews ?? 0} de ${totalRevs} reseñas favorables</p>
            </div>
            <div class="p-3 bg-amber-50 text-amber-600 rounded-xl">
              <span class="material-symbols-outlined text-2xl">sentiment_very_satisfied</span>
            </div>
          </div>
          <!-- KPI 4: Total Productos Activos -->
          <div class="p-5 bg-white rounded-xl border border-slate-border shadow-sm flex items-center justify-between hover:border-blue-300 transition">
            <div>
              <p class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Total Productos</p>
              <p class="text-2xl font-bold text-deep-obsidian mt-1">${stats.total_productos ?? 0}</p>
              <p class="text-[11px] text-gray-400 mt-0.5">En catálogo disponible</p>
            </div>
            <div class="p-3 bg-purple-50 text-purple-600 rounded-xl">
              <span class="material-symbols-outlined text-2xl">inventory_2</span>
            </div>
          </div>
        </div>

        <!-- 2. BARRA DE PRODUCTOS MÁS PREGUNTADOS POR WHATSAPP / MAYOR COTIZADOS -->
        <div class="bg-white rounded-2xl border border-slate-border p-6 shadow-sm space-y-5">
          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-border pb-4">
            <div class="flex items-center gap-3">
              <div class="w-10 h-10 rounded-xl bg-green-50 text-whatsapp-green flex items-center justify-center flex-shrink-0 border border-green-200">
                <span class="material-symbols-outlined text-2xl">chat</span>
              </div>
              <div>
                <h2 class="font-display text-lg font-bold text-deep-obsidian flex items-center gap-2">
                  Productos Más Preguntados por WhatsApp & Mayor Cotizados
                </h2>
                <p class="text-xs text-gray-500">Volumen y porcentaje de cotizaciones solicitadas por clientes directamente al WhatsApp de atención.</p>
              </div>
            </div>
            <span class="text-xs font-bold bg-green-50 text-whatsapp-green border border-green-200 px-3 py-1 rounded-full flex items-center gap-1.5">
              <span class="w-2 h-2 rounded-full bg-whatsapp-green animate-pulse"></span>
              En Vivo
            </span>
          </div>
          <!-- Barras de Progreso Comparativas -->
          <div class="space-y-4 pt-1">
            ${loadError ? `
              <div class="p-4 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                Error cargando métricas del backend: ${loadError}
              </div>
            ` : (whatsappTop.length > 0 ? whatsappTop.map((item, index) => {
              const rankColor = index === 0 
                ? 'bg-amber-500 text-white' 
                : (index === 1 ? 'bg-slate-400 text-white' : (index === 2 ? 'bg-amber-700 text-white' : 'bg-slate-200 text-gray-700'));
              return `
                <div class="p-3.5 bg-slate-surface/60 rounded-xl border border-slate-border hover:bg-slate-surface transition space-y-2">
                  <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div class="flex items-center gap-2.5">
                      <span class="w-6 h-6 rounded-full ${rankColor} text-[11px] font-bold font-display flex items-center justify-center flex-shrink-0 shadow-sm">
                        #${index + 1}
                      </span>
                      <div>
                        <p class="text-xs font-bold text-deep-obsidian leading-tight">${item.name}</p>
                        <p class="text-[11px] text-gray-500">${item.brand || 'El Vecino'} · <span class="font-medium text-gray-600">${item.category || 'Electrodoméstico'}</span></p>
                      </div>
                    </div>
                    <div class="flex items-center gap-3 self-end sm:self-center">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold border ${item.badge_color || 'bg-blue-50 text-blue-700 border-blue-200'}">
                        ${item.tendencia || 'Frecuente'}
                      </span>
                      <div class="text-right">
                        <span class="text-xs font-black text-whatsapp-green font-display">${item.consultas_count} consultas</span>
                        <span class="text-[10px] text-gray-400 block">WhatsApp</span>
                      </div>
                    </div>
                  </div>
                  <!-- Barra de Progreso Visual -->
                  <div class="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
                    <div 
                      class="h-2.5 rounded-full bg-gradient-to-r from-emerald-500 to-whatsapp-green transition-all duration-700" 
                      style="width: ${item.porcentaje || 50}%"
                      title="${item.porcentaje}% de demanda relativa"
                    ></div>
                  </div>
                </div>
              `;
            }).join('') : `
              <p class="text-sm text-gray-500 py-6 text-center">No hay consultas registradas en el backend todavía.</p>
            `)}
          </div>
        </div>

        <!-- 3. Sección Comparativa: Top 5 Productos Destacados vs. Alertas de Reclamos -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <!-- Columna A: Top 5 Productos Destacados -->
          <div class="bg-white rounded-xl border border-slate-border p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-4">
                <div class="flex items-center gap-2">
                  <span class="p-2 bg-amber-50 text-amber-600 rounded-lg flex items-center">
                    <span class="material-symbols-outlined">workspace_premium</span>
                  </span>
                  <div>
                    <h3 class="font-display text-lg font-bold text-deep-obsidian">Top 5 Productos Más Populares</h3>
                    <p class="text-xs text-gray-500">Líderes en visualizaciones en el catálogo web</p>
                  </div>
                </div>
                <span class="text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 px-2 py-0.5 rounded-full">Top 5</span>
              </div>
              <div class="divide-y divide-slate-border">
                ${top5Items.length > 0 ? top5Items.map((item, index) => `
                  <div class="py-3 flex items-center justify-between gap-3">
                    <div class="flex items-center gap-3">
                      <span class="w-6 h-6 flex items-center justify-center font-display font-bold text-xs rounded-full border text-amber-600 bg-amber-50 border-amber-200">
                        #${index + 1}
                      </span>
                      <div>
                        <p class="text-sm font-semibold text-deep-obsidian line-clamp-1">${item.name}</p>
                        <p class="text-xs text-gray-500">${item.brand || 'El Vecino'}</p>
                      </div>
                    </div>
                    <div class="text-right flex items-center gap-2">
                      <span class="inline-flex items-center gap-1 text-xs font-bold text-electric-blue bg-blue-50 px-2 py-1 rounded-md border border-blue-100" title="Vistas">
                        <span class="material-symbols-outlined text-xs">visibility</span>
                        ${item.views ?? 0}
                      </span>
                    </div>
                  </div>
                `).join('') : '<p class="text-sm text-gray-500 py-6 text-center">No hay productos destacados disponibles.</p>'}
              </div>
            </div>
            <div class="mt-4 pt-3 border-t border-slate-border">
              <a href="#/products" class="text-xs font-semibold text-electric-blue hover:underline flex items-center justify-between">
                <span>Ver catálogo completo de productos</span>
                <span class="material-symbols-outlined text-sm">arrow_forward</span>
              </a>
            </div>
          </div>

          <!-- Columna B: Alertas de Reclamos -->
          <div class="bg-white rounded-xl border border-slate-border p-5 shadow-sm flex flex-col justify-between">
            <div>
              <div class="flex items-center justify-between mb-4">
                <div class="flex items-center gap-2">
                  <span class="p-2 bg-red-50 text-red-600 rounded-lg flex items-center">
                    <span class="material-symbols-outlined">report_problem</span>
                  </span>
                  <div>
                    <h3 class="font-display text-lg font-bold text-deep-obsidian">Alertas de Reclamos</h3>
                    <p class="text-xs text-gray-500">Comentarios de clientes pendientes de atención inmediata</p>
                  </div>
                </div>
                <a href="#/reviews" class="text-xs font-semibold bg-red-50 text-red-800 border border-red-200 px-2.5 py-0.5 rounded-full hover:bg-red-100 transition">
                  ${complaintAlerts.length} ${complaintAlerts.length === 1 ? 'Alerta' : 'Alertas'}
                </a>
              </div>
              <div class="divide-y divide-slate-border">
                ${complaintAlerts.length > 0 ? complaintAlerts.map(alert => `
                  <div class="py-3 space-y-1.5">
                    <div class="flex items-center justify-between">
                      <div class="flex items-center gap-2">
                        <span class="material-symbols-outlined text-base text-red-500">warning</span>
                        <p class="text-sm font-bold text-deep-obsidian">${alert.name}</p>
                      </div>
                      <span class="px-2 py-0.5 text-[11px] font-bold rounded-full bg-red-100 text-red-800 border border-red-200">
                        ${alert.negative_reviews_count ?? 0} ${alert.negative_reviews_count === 1 ? 'reclamo' : 'reclamos'}
                      </span>
                    </div>
                    <div class="bg-slate-surface p-2.5 rounded-lg border border-slate-border text-xs text-gray-600 italic">
                      "${alert.latest_comment || 'Comentario de insatisfacción'}"
                    </div>
                  </div>
                `).join('') : `
                  <div class="py-8 flex flex-col items-center justify-center text-center">
                    <span class="material-symbols-outlined text-3xl text-emerald-500 mb-1">verified</span>
                    <p class="text-sm font-semibold text-deep-obsidian">¡Excelente! Sin alertas de reclamos</p>
                    <p class="text-xs text-gray-500 mt-0.5">Todos los productos mantienen opiniones positivas.</p>
                  </div>
                `}
              </div>
            </div>
            <div class="mt-4 pt-3 border-t border-slate-border">
              <a href="#/reviews" class="text-xs font-semibold text-rose-600 hover:underline flex items-center justify-between">
                <span>Ir al módulo de moderación de reseñas</span>
                <span class="material-symbols-outlined text-sm">arrow_forward</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    `;
  },

  bindEvents() {
    // NOTA: Se eliminaron los eventos de "form-store-settings" y "btn-test-main-whatsapp" 
    // ya que ese bloque visual fue removido del render() para evitar código muerto.
  }
};