/**
 * tiktok.js - TikTok showcase controller connected to Django Backend (/api/tiktok/)
 * Reproducción inline sin modal, pausa automática del video anterior,
 * pantalla completa por tarjeta y detección interna de videos eliminados o URLs inválidas.
 */

function initTiktokShowcase() {
  if (window.Navbar) window.Navbar.mount('#navbar-mount', 'tiktok');
  if (window.Footer) window.Footer.mount('#footer-mount', 'tiktok');

  const gridContainer = document.getElementById('tiktokGrid');
  const paginationContainer = document.getElementById('tiktokPagination');
  const resultsCountEl = document.getElementById('tiktokResultsCount');
  const searchInput = document.getElementById('tiktokSearchInput');
  const searchClearBtn = document.getElementById('tiktokSearchClear');
  const sortSelect = document.getElementById('tiktokSortSelect');
  const pageSizeSelect = document.getElementById('tiktokPageSizeSelect');

  const urlParams = new URLSearchParams(window.location.search);

  const state = {
    page: Math.max(1, parseInt(urlParams.get('page') || '1', 10) || 1),
    pageSize: Math.max(1, parseInt(urlParams.get('page_size') || '9', 10) || 9),
    search: (urlParams.get('q') || '').trim(),
    ordering: urlParams.get('ordering') || '-published_at,-id',
    totalPages: 1,
    totalItems: 0,
    videos: [],
    isLoading: false
  };

  let searchDebounceTimer = null;
  let activeVideoId = null;
  let cssFullscreenVideoId = null;

  // Map<string, { id, card, stage, slot, iframe, ready, pauseFallbackTimer }>
  const playerInstances = new Map();
  const verifiedThumbIds = new Set();
  const verifiedPlayIds = new Set();
  const reportedDeletedIds = new Set();

  if (searchInput && state.search) {
    searchInput.value = state.search;
    if (searchClearBtn) searchClearBtn.classList.remove('hidden');
  }
  if (sortSelect) {
    const validOrderings = ['-published_at,-id', 'published_at,id'];
    state.ordering = validOrderings.includes(state.ordering) ? state.ordering : '-published_at,-id';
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

  function formatDuration(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds || 0)));
    if (!total) return '';
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  function isValidHttpTikTokUrl(rawUrl) {
    if (!rawUrl || typeof rawUrl !== 'string') return false;
    try {
      const parsed = new URL(rawUrl.trim());
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
      const host = parsed.hostname.toLowerCase();
      return host === 'tiktok.com' || host.endsWith('.tiktok.com');
    } catch {
      return false;
    }
  }

  function buildInlinePlayerUrl(video) {
    const rawVideoId = String(video?.video_id || '').trim();
    if (/^\d+$/.test(rawVideoId)) {
      return `https://www.tiktok.com/player/v1/${encodeURIComponent(rawVideoId)}?autoplay=1&music_info=0&description=0&controls=1&rel=0`;
    }
    if (isValidHttpTikTokUrl(video?.embed_url)) {
      return video.embed_url;
    }
    return '';
  }

  function isValidTikTokVideo(video) {
    if (!video || !video.id) return false;
    if (!isValidHttpTikTokUrl(video.video_url)) return false;

    const rawVideoId = String(video.video_id || '').trim();
    const hasNumericId = /^\d+$/.test(rawVideoId);
    const urlPathHasVideo = /\/video\/\d+/i.test(video.video_url) || /^https?:\/\/(vm|vt)\.tiktok\.com\//i.test(video.video_url);
    const playerUrl = buildInlinePlayerUrl(video);

    return (hasNumericId || urlPathHasVideo) && Boolean(playerUrl);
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
      // Ignorar si el navegador restringe history.replaceState
    }
  }

  function clearActivePlayers() {
    for (const entry of playerInstances.values()) {
      if (entry.pauseFallbackTimer) clearTimeout(entry.pauseFallbackTimer);
      if (entry.slot) entry.slot.innerHTML = '';
    }
    playerInstances.clear();
    activeVideoId = null;
  }

  function renderLoadingSkeletons() {
    clearActivePlayers();
    if (!gridContainer) return;
    gridContainer.innerHTML = Array.from({ length: Math.min(state.pageSize, 6) }).map(() => `
      <div class="tiktok-card tiktok-skeleton pointer-events-none" aria-hidden="true"></div>
    `).join('');
    if (paginationContainer) paginationContainer.innerHTML = '';
  }

  function renderErrorState(error) {
    clearActivePlayers();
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
        <button type="button" id="btnRetryLoadVideos" class="tiktok-btn-redirect h-10 mt-5 px-5 inline-flex flex-none text-xs">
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
    clearActivePlayers();
    if (!gridContainer) return;
    const isFiltering = Boolean(state.search);
    gridContainer.innerHTML = `
      <div class="col-span-full py-14 px-6 text-center bg-white rounded-3xl border border-slate-border shadow-sm max-w-xl mx-auto">
        <span class="material-symbols-outlined text-5xl text-electric-blue">smart_display</span>
        <h2 class="font-['Outfit'] font-bold text-xl text-deep-obsidian mt-3">
          ${isFiltering ? 'No hay videos que coincidan con tu búsqueda' : 'No hay videos disponibles'}
        </h2>
        <p class="text-sm text-gray-500 mt-1.5">
          ${
            isFiltering
              ? 'Intenta con otra palabra clave o limpia el filtro para ver los videos disponibles.'
              : 'Los videos disponibles aparecerán aquí después de la sincronización automática.'
          }
        </p>
        ${
          isFiltering
            ? `<div class="mt-5 flex justify-center">
                 <button type="button" id="btnClearEmptySearch" class="h-10 px-5 rounded-xl bg-deep-obsidian text-white text-xs font-bold hover:opacity-90 transition">Limpiar búsqueda</button>
               </div>`
            : ''
        }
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
    if (paginationContainer) paginationContainer.innerHTML = '';
  }

  function updateResultsCounter() {
    if (!resultsCountEl) return;
    if (state.totalItems === 0 || state.videos.length === 0) {
      resultsCountEl.textContent = '0 videos disponibles';
      return;
    }
    const start = (state.page - 1) * state.pageSize + 1;
    const end = Math.min(state.totalItems, start + state.videos.length - 1);
    resultsCountEl.textContent = `Mostrando ${start}–${end} de ${state.totalItems} videos`;
  }

  function exitCardFullscreenIfActive(videoId = null) {
    const fsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (fsEl && (!videoId || fsEl.dataset?.videoId === String(videoId))) {
      try {
        if (document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        } else if (document.webkitExitFullscreen) {
          document.webkitExitFullscreen();
        }
      } catch {}
    }

    if (cssFullscreenVideoId && (!videoId || cssFullscreenVideoId === String(videoId))) {
      const fsCard = gridContainer?.querySelector(`.tiktok-card[data-video-id="${cssFullscreenVideoId}"]`);
      fsCard?.classList.remove('is-css-fullscreen');
      cssFullscreenVideoId = null;
      document.body.style.overflow = '';
      syncFullscreenButtonIcons();
    }
  }

  function removeVideoFromUI(videoId) {
    const key = String(videoId);
    exitCardFullscreenIfActive(key);

    if (activeVideoId === key) {
      activeVideoId = null;
    }
    const entry = playerInstances.get(key);
    if (entry?.pauseFallbackTimer) clearTimeout(entry.pauseFallbackTimer);
    playerInstances.delete(key);

    state.videos = state.videos.filter(v => String(v.id) !== key);
    state.totalItems = Math.max(0, state.totalItems - 1);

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

  /**
   * Funcionalidad interna del frontend: cuando un video falla al cargar o su URL es inválida,
   * se notifica silenciosamente al backend para marcarlo como eliminado lógico y se retira de la vista.
   */
  async function markVideoDeletedInternally(videoId, { reason = 'playback_load_error', errorDetail = '', verify = false, removeImmediately = true } = {}) {
    const key = String(videoId);
    if (reportedDeletedIds.has(key)) {
      if (removeImmediately) removeVideoFromUI(key);
      return;
    }
    reportedDeletedIds.add(key);

    if (removeImmediately) {
      removeVideoFromUI(key);
    }

    try {
      await window.TiktokApi.reportUnavailable(videoId, {
        reason,
        error_detail: errorDetail,
        verify
      });
    } catch (err) {
      console.debug(`[tiktok.js] Reporte interno de baja para #${key}:`, err?.message || err);
    }
  }

  async function handleThumbnailError(imgEl, videoId) {
    const fallbackEl = imgEl.parentElement?.querySelector('.tiktok-card-fallback');
    const showFallback = () => {
      imgEl.style.display = 'none';
      if (fallbackEl) fallbackEl.style.display = 'flex';
    };

    const key = String(videoId);
    if (verifiedThumbIds.has(key)) {
      showFallback();
      return;
    }
    verifiedThumbIds.add(key);

    try {
      const outcome = await window.TiktokApi.verifyVideo(videoId);
      if (outcome?.deleted || outcome?.is_available === false) {
        removeVideoFromUI(key);
        return;
      }
      if (outcome?.is_available && outcome.thumbnail_url && outcome.thumbnail_url !== imgEl.src) {
        imgEl.src = outcome.thumbnail_url;
        const target = state.videos.find(v => String(v.id) === key);
        if (target) {
          target.thumbnail = outcome.thumbnail_url;
          target.thumbnail_url = outcome.thumbnail_url;
        }
        return;
      }
    } catch (err) {
      if (err?.status === 404 || err?.status === 410) {
        removeVideoFromUI(key);
        return;
      }
      console.debug('[tiktok.js] Error verificando miniatura:', err?.message || err);
    }

    showFallback();
  }

  async function verifyVideoOnPlayback(video) {
    const key = String(video.id);
    if (verifiedPlayIds.has(key)) return;
    verifiedPlayIds.add(key);

    try {
      await window.TiktokApi.getVideoById(video.id, { verify: true });
    } catch (err) {
      if (err?.status === 404 || err?.status === 410) {
        removeVideoFromUI(key);
      }
    }
  }

  function sendPlayerCommand(iframe, type, value = null) {
    if (!iframe || !iframe.contentWindow) return false;
    try {
      iframe.contentWindow.postMessage({
        'x-tiktok-player': true,
        type,
        value
      }, 'https://www.tiktok.com');
      return true;
    } catch {
      return false;
    }
  }

  function stopInlineVideo(videoId) {
    const key = String(videoId);
    const entry = playerInstances.get(key);
    if (!entry) return;

    if (entry.pauseFallbackTimer) {
      clearTimeout(entry.pauseFallbackTimer);
      entry.pauseFallbackTimer = null;
    }
    if (entry.slot) {
      entry.slot.innerHTML = '';
    }
    if (entry.card) {
      entry.card.classList.remove('is-playing', 'is-paused');
    }
    playerInstances.delete(key);

    if (activeVideoId === key) {
      activeVideoId = null;
    }
  }

  function pauseInlineVideo(videoId) {
    const key = String(videoId);
    const entry = playerInstances.get(key);
    if (!entry) return;

    if (entry.pauseFallbackTimer) {
      clearTimeout(entry.pauseFallbackTimer);
      entry.pauseFallbackTimer = null;
    }

    entry.card?.classList.remove('is-playing');

    // Si el reproductor TikTok aún no completó handshake o no confirmó pausa, desmontar para asegurar que no siga sonando
    if (!entry.ready || !sendPlayerCommand(entry.iframe, 'pause')) {
      stopInlineVideo(key);
      return;
    }

    entry.card?.classList.add('is-paused');
    if (activeVideoId === key) {
      activeVideoId = null;
    }

    entry.pauseFallbackTimer = setTimeout(() => {
      const current = playerInstances.get(key);
      if (current && current.card?.classList.contains('is-paused') && !current.pausedConfirmed) {
        stopInlineVideo(key);
      }
    }, 500);
  }

  function playInlineVideo(videoId) {
    const key = String(videoId);
    const video = state.videos.find(v => String(v.id) === key);
    if (!video) return;

    if (!isValidTikTokVideo(video)) {
      markVideoDeletedInternally(key, {
        reason: 'invalid_video_url',
        errorDetail: 'URL o identificador de TikTok inválido al reproducir',
        verify: false
      });
      return;
    }

    const card = gridContainer?.querySelector(`.tiktok-card[data-video-id="${key}"]`);
    const stage = card?.querySelector('.tiktok-card-stage');
    const slot = card?.querySelector('.tiktok-inline-player-slot');
    if (!card || !stage || !slot) return;

    // Al reproducir un segundo video, pausar el video anterior activo
    if (activeVideoId && activeVideoId !== key) {
      pauseInlineVideo(activeVideoId);
    }

    const existing = playerInstances.get(key);
    if (existing && existing.iframe && existing.ready) {
      existing.pausedConfirmed = false;
      card.classList.remove('is-paused');
      card.classList.add('is-playing');
      activeVideoId = key;
      sendPlayerCommand(existing.iframe, 'play');
      return;
    }

    const playerSrc = buildInlinePlayerUrl(video);
    if (!playerSrc) {
      markVideoDeletedInternally(key, {
        reason: 'invalid_player_url',
        errorDetail: 'No se pudo construir URL válida de reproductor',
        verify: false
      });
      return;
    }

    // Limpiar cualquier instancia previa incompleta
    if (existing) {
      stopInlineVideo(key);
    }

    const iframe = document.createElement('iframe');
    iframe.className = 'tiktok-inline-iframe';
    iframe.src = playerSrc;
    iframe.title = 'Reproductor de video TikTok';
    iframe.allow = 'autoplay; accelerometer; clipboard-write; encrypted-media; fullscreen; gyroscope; picture-in-picture; web-share';
    iframe.setAttribute('allowfullscreen', '');
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';

    const entry = {
      id: key,
      card,
      stage,
      slot,
      iframe,
      ready: false,
      pausedConfirmed: false,
      pauseFallbackTimer: null
    };

    iframe.addEventListener('error', () => {
      markVideoDeletedInternally(key, {
        reason: 'iframe_load_error',
        errorDetail: 'El iframe del reproductor de TikTok falló al cargar',
        verify: false
      });
    });

    slot.innerHTML = `
      <div class="tiktok-paused-shield" data-resume-id="${escapeHtml(key)}" aria-label="Reanudar video">
        <div class="tiktok-paused-shield-btn">
          <span class="material-symbols-outlined text-[30px]">play_arrow</span>
        </div>
      </div>
    `;
    slot.prepend(iframe);

    const resumeShield = slot.querySelector('.tiktok-paused-shield');
    if (resumeShield) {
      resumeShield.addEventListener('click', (e) => {
        e.stopPropagation();
        playInlineVideo(key);
      });
    }

    playerInstances.set(key, entry);
    card.classList.remove('is-paused');
    card.classList.add('is-playing');
    activeVideoId = key;

    // Validación silenciosa contra el backend; si TikTok confirma baja -> 410 y eliminación automática
    verifyVideoOnPlayback(video);
  }

  function findPlayerEntryByWindow(sourceWindow) {
    if (!sourceWindow) return null;
    for (const entry of playerInstances.values()) {
      if (entry.iframe && entry.iframe.contentWindow === sourceWindow) {
        return entry;
      }
    }
    return null;
  }

  function syncFullscreenButtonIcons() {
    if (!gridContainer) return;
    const nativeFsEl = document.fullscreenElement || document.webkitFullscreenElement;

    gridContainer.querySelectorAll('.tiktok-card').forEach(card => {
      const btn = card.querySelector('.tiktok-btn-fullscreen');
      const icon = btn?.querySelector('.material-symbols-outlined');
      const isCardFullscreen = (nativeFsEl === card) || card.classList.contains('is-css-fullscreen');
      if (icon) {
        icon.textContent = isCardFullscreen ? 'fullscreen_exit' : 'fullscreen';
      }
      if (btn) {
        const label = isCardFullscreen ? 'Salir de pantalla completa' : 'Pantalla completa';
        btn.title = label;
        btn.setAttribute('aria-label', label);
      }
    });
  }

  async function toggleCardFullscreen(videoId) {
    const key = String(videoId);
    const card = gridContainer?.querySelector(`.tiktok-card[data-video-id="${key}"]`);
    if (!card) return;

    const nativeFsEl = document.fullscreenElement || document.webkitFullscreenElement;
    if (nativeFsEl === card) {
      exitCardFullscreenIfActive(key);
      return;
    }

    if (card.classList.contains('is-css-fullscreen')) {
      exitCardFullscreenIfActive(key);
      return;
    }

    // Asegurar reproducción inline al entrar en pantalla completa
    playInlineVideo(key);

    try {
      if (card.requestFullscreen) {
        await card.requestFullscreen();
        syncFullscreenButtonIcons();
        return;
      }
      if (card.webkitRequestFullscreen) {
        card.webkitRequestFullscreen();
        syncFullscreenButtonIcons();
        return;
      }
    } catch {
      // Continuar al fallback CSS si Fullscreen API fue bloqueado
    }

    exitCardFullscreenIfActive();
    card.classList.add('is-css-fullscreen');
    cssFullscreenVideoId = key;
    document.body.style.overflow = 'hidden';
    syncFullscreenButtonIcons();
  }

  function renderVideos(rawVideos) {
    clearActivePlayers();
    if (!gridContainer) return;

    const validVideos = [];
    for (const video of rawVideos || []) {
      if (isValidTikTokVideo(video)) {
        validVideos.push(video);
      } else if (video?.id) {
        markVideoDeletedInternally(video.id, {
          reason: 'invalid_video_url',
          errorDetail: 'URL o video_id de TikTok inválido al listar',
          verify: false,
          removeImmediately: false
        });
      }
    }

    state.videos = validVideos;

    if (validVideos.length === 0) {
      renderEmptyState();
      return;
    }

    gridContainer.innerHTML = validVideos.map(video => {
      const durationStr = formatDuration(video.duration);
      const safeThumb = escapeHtml(video.thumbnail);
      const safeId = escapeHtml(video.id);
      const safeVideoUrl = escapeHtml(video.video_url);

      return `
        <article class="tiktok-card group" data-video-id="${safeId}">
          <div
            class="tiktok-card-stage"
            data-play-trigger="${safeId}"
            tabindex="0"
            role="button"
            aria-label="Reproducir video"
          >
            ${
              safeThumb
                ? `<img src="${safeThumb}" alt="Video TikTok" class="tiktok-card-bg" loading="lazy" data-thumb-id="${safeId}">
                   <div class="tiktok-card-fallback" style="display: none;">
                     <span class="material-symbols-outlined text-4xl text-neon-cyan">smart_display</span>
                   </div>`
                : `<div class="tiktok-card-fallback">
                     <span class="material-symbols-outlined text-4xl text-neon-cyan">smart_display</span>
                   </div>`
            }
            <div class="tiktok-card-overlay"></div>

            ${
              durationStr
                ? `<div class="tiktok-duration-badge">${escapeHtml(durationStr)}</div>`
                : ''
            }

            <div class="tiktok-play-center" aria-hidden="true">
              <span class="material-symbols-outlined text-[30px]">play_arrow</span>
            </div>

            <div class="tiktok-inline-player-slot" data-player-slot="${safeId}"></div>
          </div>

          <div class="tiktok-card-actions">
            <a
              href="${safeVideoUrl}"
              target="_blank"
              rel="noopener noreferrer"
              class="tiktok-btn-redirect"
              data-external-id="${safeId}"
              title="Ver video en TikTok"
            >
              <span class="material-symbols-outlined text-[18px]">open_in_new</span>
              <span>Ver en TikTok</span>
            </a>

            <button
              type="button"
              class="tiktok-btn-fullscreen"
              data-fullscreen-id="${safeId}"
              title="Pantalla completa"
              aria-label="Pantalla completa"
            >
              <span class="material-symbols-outlined text-[20px]">fullscreen</span>
            </button>
          </div>
        </article>
      `;
    }).join('');

    // Verificación interna de miniaturas rotas
    gridContainer.querySelectorAll('img[data-thumb-id]').forEach(img => {
      img.addEventListener('error', () => handleThumbnailError(img, img.dataset.thumbId));
    });

    // Al presionar el video, reproducir directamente sin modal
    gridContainer.querySelectorAll('[data-play-trigger]').forEach(stage => {
      const vid = stage.dataset.playTrigger;
      stage.addEventListener('click', () => playInlineVideo(vid));
      stage.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          playInlineVideo(vid);
        }
      });
    });

    // Validación silenciosa del enlace de redirección a TikTok
    gridContainer.querySelectorAll('a[data-external-id]').forEach(link => {
      const vid = link.dataset.externalId;
      link.addEventListener('click', e => {
        e.stopPropagation();
        const target = state.videos.find(v => String(v.id) === String(vid));
        if (!target || !isValidHttpTikTokUrl(target.video_url)) {
          e.preventDefault();
          markVideoDeletedInternally(vid, {
            reason: 'invalid_video_url',
            errorDetail: 'Enlace de TikTok inválido al intentar abrirlo',
            verify: false
          });
        }
      });
    });

    // Botón de pantalla completa por tarjeta
    gridContainer.querySelectorAll('button[data-fullscreen-id]').forEach(btn => {
      const vid = btn.dataset.fullscreenId;
      btn.addEventListener('click', e => {
        e.stopPropagation();
        toggleCardFullscreen(vid);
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

  // Listener global de eventos del reproductor oficial de TikTok (/player/v1/)
  window.addEventListener('message', event => {
    if (!event.origin || !event.origin.includes('tiktok.com')) return;
    const data = event.data;
    if (!data || !data['x-tiktok-player']) return;

    const entry = findPlayerEntryByWindow(event.source);
    if (!entry) return;

    if (data.type === 'onPlayerReady') {
      entry.ready = true;
      if (activeVideoId && activeVideoId !== entry.id) {
        pauseInlineVideo(entry.id);
      }
      return;
    }

    if (data.type === 'onStateChange') {
      const code = Number(data.value);
      if (code === 1) {
        entry.pausedConfirmed = false;
        if (activeVideoId && activeVideoId !== entry.id) {
          pauseInlineVideo(activeVideoId);
        }
        activeVideoId = entry.id;
        entry.card?.classList.remove('is-paused');
        entry.card?.classList.add('is-playing');
      } else if (code === 2 || code === 0) {
        entry.pausedConfirmed = true;
        if (entry.pauseFallbackTimer) {
          clearTimeout(entry.pauseFallbackTimer);
          entry.pauseFallbackTimer = null;
        }
        entry.card?.classList.remove('is-playing');
        entry.card?.classList.add('is-paused');
        if (activeVideoId === entry.id) {
          activeVideoId = null;
        }
      }
      return;
    }

    if (data.type === 'onError') {
      markVideoDeletedInternally(entry.id, {
        reason: 'playback_load_error',
        errorDetail: `TikTok player onError: ${JSON.stringify(data.value ?? '')}`,
        verify: false
      });
    }
  });

  document.addEventListener('fullscreenchange', syncFullscreenButtonIcons);
  document.addEventListener('webkitfullscreenchange', syncFullscreenButtonIcons);

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && cssFullscreenVideoId) {
      exitCardFullscreenIfActive();
    }
  });

  // Search, sort & page size listeners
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
      clearTimeout(searchDebounceTimer);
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

  loadVideos();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTiktokShowcase);
  } else {
    initTiktokShowcase();
  }
}
