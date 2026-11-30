/**
 * tiktok.js - TikTok showcase controller connected to Django Backend (/api/tiktok/)
 * Maneja paginación del servidor, búsqueda, ordenamiento, reproductor modal y
 * detección/notificación de videos eliminados o no disponibles.
 */

document.addEventListener('DOMContentLoaded', () => {
  if (window.Navbar) window.Navbar.mount('#navbar-mount', 'tiktok');
  if (window.Footer) window.Footer.mount('#footer-mount', 'tiktok');

  const gridContainer = document.getElementById('tiktokGrid');
  const paginationContainer = document.getElementById('tiktokPagination');
  const resultsCountEl = document.getElementById('tiktokResultsCount');
  const searchInput = document.getElementById('tiktokSearchInput');
  const searchClearBtn = document.getElementById('tiktokSearchClear');
  const sortSelect = document.getElementById('tiktokSortSelect');
  const pageSizeSelect = document.getElementById('tiktokPageSizeSelect');
  const syncStatusTextEl = document.getElementById('tiktokSyncStatusText');
  const btnSync = document.getElementById('btnSyncTiktok');
  const btnSyncIcon = document.getElementById('btnSyncIcon');
  const btnSyncLabel = document.getElementById('btnSyncLabel');

  // Modal Elements
  const modal = document.getElementById('tiktokPlayerModal');
  const modalCloseBtn = document.getElementById('tiktokModalClose');
  const playerContainer = document.getElementById('tiktokPlayerContainer');
  const modalAuthor = document.getElementById('tiktokModalAuthor');
  const modalDate = document.getElementById('tiktokModalDate');
  const modalTitle = document.getElementById('tiktokModalTitle');
  const modalDesc = document.getElementById('tiktokModalDesc');
  const modalViews = document.getElementById('tiktokModalViews');
  const modalLikes = document.getElementById('tiktokModalLikes');
  const modalComments = document.getElementById('tiktokModalComments');
  const modalShares = document.getElementById('tiktokModalShares');
  const modalWhatsApp = document.getElementById('tiktokModalWhatsApp');
  const modalExternalUrl = document.getElementById('tiktokModalExternalUrl');
  const modalReportBtn = document.getElementById('tiktokModalReportBtn');

  const urlParams = new URLSearchParams(window.location.search);

  const state = {
    page: Math.max(1, parseInt(urlParams.get('page') || '1', 10) || 1),
    pageSize: Math.max(1, parseInt(urlParams.get('page_size') || '9', 10) || 9),
    search: (urlParams.get('q') || '').trim(),
    ordering: urlParams.get('ordering') || '-published_at,-id',
    totalPages: 1,
    totalItems: 0,
    videos: [],
    isLoading: false,
    isSyncing: false
  };

  let currentModalVideo = null;
  let searchDebounceTimer = null;
  const verifiedThumbIds = new Set();

  if (searchInput && state.search) {
    searchInput.value = state.search;
    if (searchClearBtn) searchClearBtn.classList.remove('hidden');
  }
  if (sortSelect) {
    sortSelect.value = state.ordering;
  }
  if (pageSizeSelect) {
    const allowedSizes = ['6', '9', '12', '24'];
    pageSizeSelect.value = allowedSizes.includes(String(state.pageSize)) ? String(state.pageSize) : '9';
    state.pageSize = parseInt(pageSizeSelect.value, 10);
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatCompactNumber(num) {
    const n = Number(num || 0);
    if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace(/\.0$/, '')}M`;
    if (n >= 1000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}K`;
    return n.toLocaleString('es-CO');
  }

  function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    if (!total) return '';
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  function formatDate(isoDate) {
    if (!isoDate) return 'Reciente';
    try {
      const date = new Date(isoDate);
      if (Number.isNaN(date.getTime())) return 'Reciente';
      return date.toLocaleDateString('es-CO', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      });
    } catch {
      return 'Reciente';
    }
  }

  function notifyToast(type, message, title = '') {
    if (window.Toast && typeof window.Toast[type] === 'function') {
      window.Toast[type](message, title);
    }
  }

  function buildWhatsAppQuoteUrl(video) {
    const phone = (window.CONFIG?.WHATSAPP_PHONE || window.CONFIG?.whatsappNumber || '573001234567').replace(/\D/g, '');
    const msg = `¡Hola EL VECINO! Vi su video en TikTok "${video.title}" (${video.video_url}) y deseo consultar disponibilidad y precio.`;
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  }

  function syncBrowserUrl() {
    try {
      const nextParams = new URLSearchParams();
      if (state.page > 1) nextParams.set('page', String(state.page));
      if (state.pageSize !== 9) nextParams.set('page_size', String(state.pageSize));
      if (state.search) nextParams.set('q', state.search);
      if (state.ordering && state.ordering !== '-published_at,-id') nextParams.set('ordering', state.ordering);
      const query = nextParams.toString();
      const nextUrl = `${window.location.pathname}${query ? `?${query}` : ''}`;
      window.history.replaceState(null, '', nextUrl);
    } catch {
      // Ignorar si el navegador restringe replaceState (ej. file://)
    }
  }

  function renderLoadingSkeletons() {
    if (!gridContainer) return;
    gridContainer.innerHTML = Array.from({ length: Math.min(state.pageSize, 6) }).map(() => `
      <div class="tiktok-card tiktok-skeleton pointer-events-none" aria-hidden="true">
        <div class="tiktok-card-content">
          <div class="h-3 w-28 rounded bg-white/15"></div>
          <div class="h-5 w-3/4 rounded bg-white/20"></div>
          <div class="h-10 w-full rounded-xl bg-white/15 mt-2"></div>
        </div>
      </div>
    `).join('');
    if (paginationContainer) paginationContainer.innerHTML = '';
  }

  function renderErrorState(error) {
    if (!gridContainer) return;
    gridContainer.innerHTML = `
      <div class="col-span-full py-14 px-6 text-center bg-white rounded-3xl border border-slate-border shadow-sm max-w-xl mx-auto">
        <span class="material-symbols-outlined text-5xl text-rose-500">cloud_off</span>
        <h2 class="font-['Outfit'] font-bold text-xl text-deep-obsidian mt-3">
          No se pudieron cargar los videos de TikTok
        </h2>
        <p class="text-sm text-gray-500 mt-1.5">
          ${escapeHtml(error?.message || 'Verifica que el servidor backend Django esté activo.')}
        </p>
        <button type="button" id="btnRetryLoadVideos" class="btn-card-quote h-10 mt-5 text-xs">
          <span class="material-symbols-outlined text-[16px]">refresh</span>
          <span>Reintentar conexión</span>
        </button>
      </div>
    `;
    const retryBtn = document.getElementById('btnRetryLoadVideos');
    if (retryBtn) retryBtn.addEventListener('click', () => loadVideos());
    if (paginationContainer) paginationContainer.innerHTML = '';
    if (resultsCountEl) resultsCountEl.textContent = 'Sin conexión';
  }

  function renderEmptyState() {
    if (!gridContainer) return;
    const isFiltering = Boolean(state.search);
    gridContainer.innerHTML = `
      <div class="col-span-full py-14 px-6 text-center bg-white rounded-3xl border border-slate-border shadow-sm max-w-xl mx-auto">
        <span class="material-symbols-outlined text-5xl text-electric-blue">smart_display</span>
        <h2 class="font-['Outfit'] font-bold text-xl text-deep-obsidian mt-3">
          ${isFiltering ? 'No hay videos que coincidan con tu búsqueda' : 'Aún no hay videos sincronizados'}
        </h2>
        <p class="text-sm text-gray-500 mt-1.5">
          ${
            isFiltering
              ? 'Intenta con otra palabra clave o limpia el filtro para ver todo el catálogo.'
              : 'Puedes sincronizar ahora los videos publicados en @elvecinocom011.'
          }
        </p>
        <div class="mt-5 flex flex-wrap justify-center gap-3">
          ${
            isFiltering
              ? `<button type="button" id="btnClearEmptySearch" class="h-10 px-5 rounded-xl bg-deep-obsidian text-white text-xs font-bold hover:opacity-90 transition">Limpiar búsqueda</button>`
              : `<button type="button" id="btnEmptySync" class="btn-card-quote h-10 text-xs">
                  <span class="material-symbols-outlined text-[16px]">sync</span>
                  <span>Sincronizar videos ahora</span>
                </button>`
          }
        </div>
      </div>
    `;
    const clearBtn = document.getElementById('btnClearEmptySearch');
    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        state.search = '';
        state.page = 1;
        if (searchInput) searchInput.value = '';
        if (searchClearBtn) searchClearBtn.classList.add('hidden');
        loadVideos();
      });
    }
    const emptySyncBtn = document.getElementById('btnEmptySync');
    if (emptySyncBtn) {
      emptySyncBtn.addEventListener('click', () => triggerManualSync());
    }
    if (paginationContainer) paginationContainer.innerHTML = '';
  }

  function updateResultsCounter() {
    if (!resultsCountEl) return;
    if (state.totalItems === 0) {
      resultsCountEl.textContent = '0 videos disponibles';
      return;
    }
    const start = (state.page - 1) * state.pageSize + 1;
    const end = Math.min(state.totalItems, start + state.videos.length - 1);
    resultsCountEl.textContent = `Mostrando ${start}–${end} de ${state.totalItems} videos`;
  }

  async function handleThumbnailError(imgEl, videoId) {
    const fallbackEl = imgEl.parentElement?.querySelector('.tiktok-card-fallback');
    const showFallback = () => {
      imgEl.style.display = 'none';
      if (fallbackEl) fallbackEl.style.display = 'flex';
    };

    if (verifiedThumbIds.has(videoId)) {
      showFallback();
      return;
    }
    verifiedThumbIds.add(videoId);

    try {
      const outcome = await window.TiktokApi.verifyVideo(videoId);
      if (outcome?.deleted) {
        removeVideoFromUI(videoId, 'Un video que ya no existe en TikTok fue retirado del catálogo.');
        return;
      }
      if (outcome?.is_available && outcome.thumbnail_url && outcome.thumbnail_url !== imgEl.src) {
        imgEl.src = outcome.thumbnail_url;
        const target = state.videos.find(v => String(v.id) === String(videoId));
        if (target) {
          target.thumbnail = outcome.thumbnail_url;
          target.thumbnail_url = outcome.thumbnail_url;
        }
        return;
      }
    } catch (err) {
      console.debug('[tiktok.js] No se pudo verificar miniatura rota:', err);
    }

    showFallback();
  }

  function removeVideoFromUI(videoId, toastMessage = '') {
    state.videos = state.videos.filter(v => String(v.id) !== String(videoId));
    state.totalItems = Math.max(0, state.totalItems - 1);

    if (toastMessage) {
      notifyToast('info', toastMessage, 'Catálogo actualizado');
    }

    if (state.videos.length === 0 && state.page > 1) {
      state.page -= 1;
      loadVideos();
      return;
    }

    if (state.videos.length === 0) {
      loadVideos();
      return;
    }

    renderVideos(state.videos);
    updateResultsCounter();
  }

  function renderVideos(videos) {
    if (!gridContainer) return;

    if (!videos || videos.length === 0) {
      renderEmptyState();
      return;
    }

    gridContainer.innerHTML = videos.map(video => {
      const waUrl = buildWhatsAppQuoteUrl(video);
      const durationStr = formatDuration(video.duration);
      const dateStr = formatDate(video.published_at);
      const safeTitle = escapeHtml(video.title);
      const safeAuthor = escapeHtml(video.author);
      const safeThumb = escapeHtml(video.thumbnail);
      const safeId = escapeHtml(video.id);

      return `
        <article class="tiktok-card group" data-video-id="${safeId}" tabindex="0" role="button" aria-label="Reproducir ${safeTitle}">
          ${
            safeThumb
              ? `<img src="${safeThumb}" alt="${safeTitle}" class="tiktok-card-bg" loading="lazy" data-thumb-id="${safeId}">
                 <div class="tiktok-card-fallback" style="display: none;">
                   <span class="material-symbols-outlined text-4xl text-neon-cyan">smart_display</span>
                   <span class="text-xs font-semibold">${safeAuthor}</span>
                 </div>`
              : `<div class="tiktok-card-fallback">
                   <span class="material-symbols-outlined text-4xl text-neon-cyan">smart_display</span>
                   <span class="text-xs font-semibold">${safeAuthor}</span>
                 </div>`
          }
          <div class="tiktok-card-overlay"></div>

          <!-- Top Badges -->
          <div class="absolute top-4 left-4 right-4 z-10 flex items-center justify-between gap-2">
            <div class="flex items-center gap-1.5 bg-black/65 backdrop-blur-md px-3 py-1 rounded-full text-xs text-white border border-white/15">
              <span class="material-symbols-outlined text-neon-magenta text-[15px]">visibility</span>
              <span class="font-bold">${escapeHtml(formatCompactNumber(video.views))}</span>
            </div>

            <div class="flex items-center gap-1.5">
              ${
                video.is_pinned
                  ? `<span class="px-2.5 py-1 rounded-full bg-neon-magenta/90 text-white text-[10px] font-bold uppercase tracking-wide">Fijado</span>`
                  : ''
              }
              ${
                durationStr
                  ? `<span class="px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-white text-[11px] font-bold border border-white/15">${escapeHtml(durationStr)}</span>`
                  : ''
              }
            </div>
          </div>

          <!-- Play Button -->
          <div class="tiktok-play-center" aria-hidden="true">
            <span class="material-symbols-outlined text-[30px]">play_arrow</span>
          </div>

          <!-- Side Engagement Stats -->
          <div class="tiktok-stats-column">
            <div class="tiktok-stat-chip" title="Me gusta">
              <div class="tiktok-stat-icon">
                <span class="material-symbols-outlined text-[17px] text-neon-magenta">favorite</span>
              </div>
              <span>${escapeHtml(formatCompactNumber(video.likes))}</span>
            </div>
            <div class="tiktok-stat-chip" title="Comentarios">
              <div class="tiktok-stat-icon">
                <span class="material-symbols-outlined text-[17px] text-neon-cyan">chat_bubble</span>
              </div>
              <span>${escapeHtml(formatCompactNumber(video.comments))}</span>
            </div>
          </div>

          <!-- Bottom Content -->
          <div class="tiktok-card-content">
            <div class="flex items-center gap-2 text-xs text-cyan-400 font-bold">
              <span>${safeAuthor}</span>
              <span>•</span>
              <span class="text-gray-300 font-medium">${escapeHtml(dateStr)}</span>
            </div>

            <h3 class="font-['Outfit'] font-bold text-base text-white leading-snug line-clamp-2 pr-10">
              ${safeTitle}
            </h3>

            <div class="pt-1 flex items-center gap-2">
              <a
                href="${escapeHtml(waUrl)}"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-card-quote flex-1 h-10 text-xs justify-center"
                data-stop-modal="true"
              >
                <span class="material-symbols-outlined text-[16px]">chat</span>
                <span>Cotizar este Producto</span>
              </a>

              <button
                type="button"
                class="h-10 w-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/15 text-white flex items-center justify-center transition"
                title="Reproducir video"
                data-play-id="${safeId}"
              >
                <span class="material-symbols-outlined text-[20px]">fullscreen</span>
              </button>
            </div>
          </div>
        </article>
      `;
    }).join('');

    // Wire thumbnail error auto-verification
    gridContainer.querySelectorAll('img[data-thumb-id]').forEach(img => {
      img.addEventListener('error', () => handleThumbnailError(img, img.dataset.thumbId));
    });

    // Wire card click / keyboard / stop propagation on WA link
    gridContainer.querySelectorAll('a[data-stop-modal="true"]').forEach(link => {
      link.addEventListener('click', e => e.stopPropagation());
    });

    gridContainer.querySelectorAll('.tiktok-card').forEach(card => {
      const vid = card.dataset.videoId;
      card.addEventListener('click', () => openVideoModal(vid));
      card.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openVideoModal(vid);
        }
      });
    });
  }

  function renderPagination() {
    if (!paginationContainer) return;

    if (state.totalPages <= 1) {
      paginationContainer.innerHTML = '';
      return;
    }

    const pages = [];
    const current = state.page;
    const total = state.totalPages;
    const delta = 2;

    pages.push(1);
    const start = Math.max(2, current - delta);
    const end = Math.min(total - 1, current + delta);
    if (start > 2) pages.push('...');
    for (let i = start; i <= end; i += 1) pages.push(i);
    if (end < total - 1) pages.push('...');
    if (total > 1) pages.push(total);

    paginationContainer.innerHTML = `
      <button
        type="button"
        class="tiktok-page-btn"
        data-page="${current - 1}"
        ${current <= 1 ? 'disabled' : ''}
      >
        <span class="material-symbols-outlined text-[18px]">chevron_left</span>
        <span>Anterior</span>
      </button>

      ${pages.map(p => {
        if (p === '...') {
          return `<span class="px-2 text-sm font-bold text-gray-400">…</span>`;
        }
        return `
          <button
            type="button"
            class="tiktok-page-btn ${p === current ? 'active' : ''}"
            data-page="${p}"
            aria-current="${p === current ? 'page' : 'false'}"
          >
            ${p}
          </button>
        `;
      }).join('')}

      <button
        type="button"
        class="tiktok-page-btn"
        data-page="${current + 1}"
        ${current >= total ? 'disabled' : ''}
      >
        <span>Siguiente</span>
        <span class="material-symbols-outlined text-[18px]">chevron_right</span>
      </button>
    `;

    paginationContainer.querySelectorAll('button[data-page]').forEach(btn => {
      btn.addEventListener('click', () => {
        const nextPage = parseInt(btn.dataset.page, 10);
        if (!Number.isNaN(nextPage) && nextPage >= 1 && nextPage <= state.totalPages && nextPage !== state.page) {
          state.page = nextPage;
          loadVideos({ scrollToGrid: true });
        }
      });
    });
  }

  async function loadVideos({ scrollToGrid = false } = {}) {
    if (state.isLoading) return;
    state.isLoading = true;
    renderLoadingSkeletons();
    syncBrowserUrl();

    try {
      const data = await window.TiktokApi.getVideos({
        page: state.page,
        page_size: state.pageSize,
        search: state.search,
        ordering: state.ordering
      });

      state.videos = data.results || [];
      state.totalItems = data.total_items || 0;
      state.totalPages = data.total_pages || 1;
      state.page = Math.min(data.current_page || state.page, state.totalPages);

      renderVideos(state.videos);
      renderPagination();
      updateResultsCounter();

      if (scrollToGrid && gridContainer) {
        gridContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (error) {
      console.error('[tiktok.js] Error al cargar videos desde backend:', error);
      renderErrorState(error);
    } finally {
      state.isLoading = false;
    }
  }

  async function loadSyncStatus() {
    if (!syncStatusTextEl) return;
    try {
      const info = await window.TiktokApi.getSyncStatus();
      const count = Number(info?.active_videos_count ?? 0);
      const interval = Number(info?.interval_hours ?? 12);
      const lastStart = info?.last_run?.started_at;
      const lastLabel = lastStart ? formatDate(lastStart) : 'Pendiente';
      syncStatusTextEl.textContent = `${count} videos en catálogo • Sincronización cada ${interval}h (última: ${lastLabel})`;
    } catch {
      syncStatusTextEl.textContent = 'Catálogo sincronizado cada 12h';
    }
  }

  async function openVideoModal(videoId) {
    const video = state.videos.find(v => String(v.id) === String(videoId));
    if (!video || !modal) return;

    currentModalVideo = video;

    if (modalAuthor) modalAuthor.textContent = video.author;
    if (modalDate) modalDate.textContent = formatDate(video.published_at);
    if (modalTitle) modalTitle.textContent = video.title;
    if (modalDesc) {
      modalDesc.textContent = video.description || 'Demostración oficial en video de Comercializadora EL VECINO.';
    }
    if (modalViews) modalViews.textContent = formatCompactNumber(video.views);
    if (modalLikes) modalLikes.textContent = formatCompactNumber(video.likes);
    if (modalComments) modalComments.textContent = formatCompactNumber(video.comments);
    if (modalShares) modalShares.textContent = formatCompactNumber(video.shares);
    if (modalWhatsApp) modalWhatsApp.href = buildWhatsAppQuoteUrl(video);
    if (modalExternalUrl) modalExternalUrl.href = video.video_url;

    if (playerContainer) {
      const iframeSrc = video.player_url || video.embed_url;
      playerContainer.innerHTML = iframeSrc
        ? `<iframe
             class="tiktok-player-iframe"
             src="${escapeHtml(iframeSrc)}"
             title="${escapeHtml(video.title)}"
             allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
             allowfullscreen
             referrerpolicy="strict-origin-when-cross-origin"
           ></iframe>`
        : `<div class="p-6 text-center text-gray-400 text-sm">Reproductor no disponible</div>`;
    }

    modal.classList.add('open');
    document.body.style.overflow = 'hidden';

    // Validación en segundo plano al abrir: si el video ya no existe en TikTok,
    // el backend responde 410 Gone y lo elimina lógicamente de la BD.
    try {
      const fresh = await window.TiktokApi.getVideoById(video.id, { verify: true });
      if (fresh && currentModalVideo && String(currentModalVideo.id) === String(video.id)) {
        if (modalViews) modalViews.textContent = formatCompactNumber(fresh.views);
        if (modalLikes) modalLikes.textContent = formatCompactNumber(fresh.likes);
        if (modalComments) modalComments.textContent = formatCompactNumber(fresh.comments);
        if (modalShares) modalShares.textContent = formatCompactNumber(fresh.shares);
      }
    } catch (err) {
      if (err?.status === 410 || err?.status === 404) {
        closeVideoModal();
        removeVideoFromUI(
          video.id,
          'Este video dejó de estar disponible en TikTok y fue retirado automáticamente.'
        );
        loadSyncStatus();
      }
    }
  }

  function closeVideoModal() {
    if (!modal) return;
    modal.classList.remove('open');
    document.body.style.overflow = '';
    if (playerContainer) playerContainer.innerHTML = '';
    currentModalVideo = null;
  }

  async function reportCurrentVideoUnavailable() {
    if (!currentModalVideo || !modalReportBtn) return;
    const targetId = currentModalVideo.id;
    modalReportBtn.disabled = true;

    try {
      await window.TiktokApi.reportUnavailable(targetId, {
        reason: 'reported_by_frontend',
        error_detail: 'Reportado desde reproductor modal en catálogo web',
        verify: false
      });
      closeVideoModal();
      removeVideoFromUI(targetId, 'El video fue reportado como no disponible y retirado del catálogo.');
      loadSyncStatus();
    } catch (err) {
      notifyToast('error', err?.message || 'No se pudo reportar el video.', 'Error');
    } finally {
      modalReportBtn.disabled = false;
    }
  }

  async function triggerManualSync() {
    if (state.isSyncing) return;
    state.isSyncing = true;

    if (btnSync) btnSync.disabled = true;
    if (btnSyncIcon) btnSyncIcon.classList.add('animate-spin');
    if (btnSyncLabel) btnSyncLabel.textContent = 'Sincronizando...';

    try {
      const res = await window.TiktokApi.syncVideos({ full_sync: false });
      const newCount = Number(res?.new_videos_count ?? 0);
      if (newCount > 0) {
        notifyToast('success', `Se agregaron ${newCount} video(s) nuevo(s) desde TikTok.`, 'Sincronización completada');
      } else {
        notifyToast('info', 'El catálogo ya está al día con los últimos videos de @elvecinocom011.', 'Sin novedades');
      }
      state.page = 1;
      await Promise.all([loadVideos(), loadSyncStatus()]);
    } catch (err) {
      if (err?.status === 409) {
        notifyToast('warning', 'Ya hay una sincronización en progreso en este momento.', 'En proceso');
      } else {
        notifyToast('error', err?.message || 'No se pudo sincronizar con TikTok.', 'Error de sincronización');
      }
    } finally {
      state.isSyncing = false;
      if (btnSync) btnSync.disabled = false;
      if (btnSyncIcon) btnSyncIcon.classList.remove('animate-spin');
      if (btnSyncLabel) btnSyncLabel.textContent = 'Actualizar nuevos';
    }
  }

  // Event Listeners
  if (searchInput) {
    searchInput.addEventListener('input', () => {
      const val = searchInput.value.trim();
      if (searchClearBtn) searchClearBtn.classList.toggle('hidden', !val);

      clearTimeout(searchDebounceTimer);
      searchDebounceTimer = setTimeout(() => {
        state.search = val;
        state.page = 1;
        loadVideos();
      }, 350);
    });
  }

  if (searchClearBtn) {
    searchClearBtn.addEventListener('click', () => {
      if (searchInput) searchInput.value = '';
      searchClearBtn.classList.add('hidden');
      state.search = '';
      state.page = 1;
      loadVideos();
    });
  }

  if (sortSelect) {
    sortSelect.addEventListener('change', () => {
      state.ordering = sortSelect.value;
      state.page = 1;
      loadVideos();
    });
  }

  if (pageSizeSelect) {
    pageSizeSelect.addEventListener('change', () => {
      state.pageSize = parseInt(pageSizeSelect.value, 10) || 9;
      state.page = 1;
      loadVideos();
    });
  }

  if (btnSync) {
    btnSync.addEventListener('click', () => triggerManualSync());
  }

  if (modalCloseBtn) {
    modalCloseBtn.addEventListener('click', closeVideoModal);
  }

  if (modal) {
    modal.addEventListener('click', e => {
      if (e.target === modal) closeVideoModal();
    });
  }

  if (modalReportBtn) {
    modalReportBtn.addEventListener('click', reportCurrentVideoUnavailable);
  }

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal?.classList.contains('open')) {
      closeVideoModal();
    }
  });

  // Inicialización
  loadVideos();
  loadSyncStatus();
});
