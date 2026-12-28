/**
 * LongProcessModal.js - Diálogo de progreso e interacción para operaciones largas
 * (reportes PDF/Excel, catálogos con muchas imágenes, exportaciones masivas).
 */

export class LongProcessModal {
  static _escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  static DEFAULT_STAGES = [
    { atSeconds: 0, label: 'Conectando con el servidor y preparando datos...' },
    { atSeconds: 4, label: 'Recopilando productos, categorías e imágenes...' },
    { atSeconds: 16, label: 'Maquetando y ensamblando el documento...' },
    { atSeconds: 40, label: 'Optimizando páginas finales (puede tardar si hay muchos productos)...' }
  ];

  static formatElapsed(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  static formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) {
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  /**
   * Ejecuta una tarea asíncrona prolongada mostrando etapas, reloj transcurrido,
   * progreso de descarga, opción de cancelar y reintento ante errores.
   */
  static async run({
    title = 'Generando documento',
    subtitle = 'Este proceso puede tardar varios segundos según la cantidad de productos.',
    stages = LongProcessModal.DEFAULT_STAGES,
    timeoutMs = 10 * 60 * 1000,
    estimatedHint = '',
    task
  }) {
    if (typeof task !== 'function') {
      throw new Error('LongProcessModal.run requiere una función task');
    }

    return new Promise((resolve, reject) => {
      const dialogId = `long-process-dialog-${Date.now()}`;
      const timeoutMinutes = Math.max(1, Math.round(timeoutMs / 60000));
      const orderedStages = Array.isArray(stages) && stages.length > 0
        ? [...stages].sort((a, b) => a.atSeconds - b.atSeconds)
        : LongProcessModal.DEFAULT_STAGES;

      const html = `
        <dialog id="${dialogId}" class="rounded-2xl border border-slate-border shadow-2xl p-0 max-w-md w-[94vw] bg-white text-deep-obsidian font-body">
          <div class="p-6 space-y-5">
            <!-- Encabezado -->
            <div class="flex items-start gap-3.5">
              <div id="${dialogId}-icon-wrap" class="w-11 h-11 rounded-xl bg-blue-50 text-electric-blue flex items-center justify-center flex-shrink-0">
                <span id="${dialogId}-icon" class="material-symbols-outlined text-2xl animate-spin">progress_activity</span>
              </div>
              <div class="min-w-0 flex-1">
                <div class="flex items-center justify-between gap-2">
                  <h3 class="font-display text-lg font-bold text-deep-obsidian leading-tight truncate">${LongProcessModal._escapeHtml(title)}</h3>
                  <span id="${dialogId}-timer" class="text-[11px] font-mono font-semibold tabular-nums px-2 py-0.5 rounded-md bg-slate-surface border border-slate-border text-gray-600 flex-shrink-0">00:00</span>
                </div>
                <p id="${dialogId}-subtitle" class="text-xs text-gray-500 mt-1">${LongProcessModal._escapeHtml(subtitle)}</p>
                ${estimatedHint ? `<p class="text-[11px] font-medium text-electric-blue mt-1">${LongProcessModal._escapeHtml(estimatedHint)}</p>` : ''}
              </div>
            </div>

            <!-- Barra de progreso -->
            <div class="space-y-2">
              <div class="flex items-center justify-between text-xs">
                <span id="${dialogId}-stage-text" class="font-medium text-deep-obsidian truncate pr-2">
                  ${LongProcessModal._escapeHtml(orderedStages[0].label)}
                </span>
                <span id="${dialogId}-percent" class="font-semibold tabular-nums text-electric-blue flex-shrink-0">5%</span>
              </div>
              <div class="w-full h-2.5 bg-slate-surface rounded-full overflow-hidden border border-slate-border">
                <div id="${dialogId}-bar" class="h-full bg-electric-blue rounded-full transition-all duration-500 ease-out" style="width: 5%"></div>
              </div>
              <p id="${dialogId}-detail" class="text-[11px] text-gray-500 min-h-[1rem]"></p>
            </div>

            <!-- Lista de fases -->
            <div id="${dialogId}-steps" class="bg-slate-surface/70 border border-slate-border rounded-xl p-3 space-y-2">
              ${orderedStages.map((s, idx) => `
                <div class="flex items-center gap-2 text-xs transition-colors ${idx === 0 ? 'text-deep-obsidian font-medium' : 'text-gray-400'}" data-step-index="${idx}">
                  <span class="material-symbols-outlined text-base step-icon">${idx === 0 ? 'radio_button_checked' : 'radio_button_unchecked'}</span>
                  <span class="truncate">${LongProcessModal._escapeHtml(s.label)}</span>
                </div>
              `).join('')}
            </div>

            <!-- Nota informativa para procesos lentos -->
            <div id="${dialogId}-hint-box" class="hidden rounded-xl bg-blue-50/70 border border-blue-100 px-3.5 py-2.5 text-xs text-blue-900 items-start gap-2">
              <span class="material-symbols-outlined text-base text-electric-blue flex-shrink-0 mt-0.5">schedule</span>
              <span id="${dialogId}-hint-text">El servidor sigue procesando el archivo. Tiempo de espera ampliado hasta ${timeoutMinutes} min; puedes esperar aquí o cancelar si deseas ajustar filtros.</span>
            </div>

            <!-- Contenedor de error (oculto inicialmente) -->
            <div id="${dialogId}-error-box" class="hidden rounded-xl bg-red-50 border border-red-200 px-3.5 py-3 text-xs text-red-800 space-y-1">
              <p class="font-semibold flex items-center gap-1.5">
                <span class="material-symbols-outlined text-base text-red-600">error</span>
                <span>No se pudo completar la generación</span>
              </p>
              <p id="${dialogId}-error-msg" class="text-red-700 leading-relaxed"></p>
            </div>

            <!-- Acciones -->
            <div class="flex items-center justify-end gap-2.5 pt-1">
              <button type="button" id="${dialogId}-cancel" class="px-4 py-2 rounded-xl border border-slate-border bg-white text-xs font-semibold text-gray-700 hover:bg-slate-surface transition cursor-pointer">
                Cancelar
              </button>
              <button type="button" id="${dialogId}-retry" class="hidden px-4 py-2 rounded-xl bg-electric-blue hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer items-center gap-1.5">
                <span class="material-symbols-outlined text-sm">refresh</span>
                <span>Reintentar</span>
              </button>
            </div>
          </div>
        </dialog>
      `;

      document.body.insertAdjacentHTML('beforeend', html);
      const dialog = document.getElementById(dialogId);
      const timerEl = document.getElementById(`${dialogId}-timer`);
      const stageTextEl = document.getElementById(`${dialogId}-stage-text`);
      const percentEl = document.getElementById(`${dialogId}-percent`);
      const barEl = document.getElementById(`${dialogId}-bar`);
      const detailEl = document.getElementById(`${dialogId}-detail`);
      const iconWrapEl = document.getElementById(`${dialogId}-icon-wrap`);
      const iconEl = document.getElementById(`${dialogId}-icon`);
      const hintBoxEl = document.getElementById(`${dialogId}-hint-box`);
      const hintTextEl = document.getElementById(`${dialogId}-hint-text`);
      const errorBoxEl = document.getElementById(`${dialogId}-error-box`);
      const errorMsgEl = document.getElementById(`${dialogId}-error-msg`);
      const cancelBtn = document.getElementById(`${dialogId}-cancel`);
      const retryBtn = document.getElementById(`${dialogId}-retry`);
      const stepEls = Array.from(dialog.querySelectorAll('[data-step-index]'));

      let controller = null;
      let tickInterval = null;
      let startedAt = Date.now();
      let currentPhase = 'generating';
      let currentPercent = 5;
      let settled = false;
      let userCancelled = false;

      const cleanup = () => {
        clearInterval(tickInterval);
        tickInterval = null;
        if (dialog && dialog.open) dialog.close();
        dialog?.remove();
      };

      const setBar = (pct) => {
        const clamped = Math.max(0, Math.min(100, Math.round(pct)));
        currentPercent = clamped;
        if (barEl) barEl.style.width = `${clamped}%`;
        if (percentEl) percentEl.textContent = `${clamped}%`;
      };

      const syncSteps = (activeIdx) => {
        stepEls.forEach((row, idx) => {
          const stepIcon = row.querySelector('.step-icon');
          row.classList.remove('text-gray-400', 'text-deep-obsidian', 'text-emerald-700', 'font-medium');
          if (idx < activeIdx) {
            row.classList.add('text-emerald-700');
            if (stepIcon) stepIcon.textContent = 'check_circle';
          } else if (idx === activeIdx) {
            row.classList.add('text-deep-obsidian', 'font-medium');
            if (stepIcon) stepIcon.textContent = 'radio_button_checked';
          } else {
            row.classList.add('text-gray-400');
            if (stepIcon) stepIcon.textContent = 'radio_button_unchecked';
          }
        });
      };

      const updateUiFromTick = () => {
        const elapsedSec = Math.floor((Date.now() - startedAt) / 1000);
        if (timerEl) timerEl.textContent = LongProcessModal.formatElapsed(elapsedSec);

        if (currentPhase === 'generating') {
          let activeIdx = 0;
          orderedStages.forEach((stage, idx) => {
            if (elapsedSec >= stage.atSeconds) activeIdx = idx;
          });
          syncSteps(activeIdx);
          if (stageTextEl) stageTextEl.textContent = orderedStages[activeIdx].label;

          // Curva suave asintótica hasta ~82% mientras se espera el primer byte del backend
          const estimatedProgress = 6 + 76 * (1 - Math.exp(-elapsedSec / 35));
          setBar(Math.max(currentPercent, estimatedProgress));

          if (elapsedSec >= 12 && hintBoxEl) {
            hintBoxEl.classList.remove('hidden');
            hintBoxEl.classList.add('flex');
            if (elapsedSec >= 60 && hintTextEl) {
              hintTextEl.textContent = `Llevamos ${LongProcessModal.formatElapsed(elapsedSec)} generando el archivo. Documentos con muchos productos pueden tomar más de 1 minuto (espera máxima: ${timeoutMinutes} min).`;
            }
          }
          if (detailEl && !detailEl.dataset.streaming) {
            detailEl.textContent = elapsedSec < 8
              ? 'Esperando respuesta inicial del servidor...'
              : 'Generación activa en segundo plano. No cierres esta ventana.';
          }
        }
      };

      const onProgress = (progress = {}) => {
        if (progress.phase === 'downloading') {
          currentPhase = 'downloading';
          syncSteps(orderedStages.length);
          if (stageTextEl) stageTextEl.textContent = 'Descargando archivo generado...';
          if (detailEl) {
            detailEl.dataset.streaming = '1';
            const receivedLabel = LongProcessModal.formatBytes(progress.receivedBytes || 0);
            detailEl.textContent = progress.totalBytes
              ? `Recibidos ${receivedLabel} de ${LongProcessModal.formatBytes(progress.totalBytes)}`
              : `Recibidos ${receivedLabel} desde el servidor...`;
          }
          if (progress.totalBytes && progress.totalBytes > 0) {
            const dlPct = 84 + Math.round((progress.receivedBytes / progress.totalBytes) * 14);
            setBar(Math.max(currentPercent, dlPct));
          } else {
            setBar(Math.max(currentPercent, 92));
          }
        }
      };

      const showErrorState = (err) => {
        clearInterval(tickInterval);
        tickInterval = null;

        if (iconWrapEl) {
          iconWrapEl.classList.remove('bg-blue-50', 'text-electric-blue');
          iconWrapEl.classList.add('bg-red-50', 'text-red-600');
        }
        if (iconEl) {
          iconEl.classList.remove('animate-spin');
          iconEl.textContent = err?.isTimeout ? 'timer_off' : 'error';
        }
        if (barEl) {
          barEl.classList.remove('bg-electric-blue');
          barEl.classList.add('bg-red-500');
        }
        if (stageTextEl) {
          stageTextEl.textContent = err?.isTimeout
            ? 'Se agotó el tiempo de espera'
            : 'Error durante la generación';
        }
        if (hintBoxEl) {
          hintBoxEl.classList.add('hidden');
          hintBoxEl.classList.remove('flex');
        }
        if (errorBoxEl) errorBoxEl.classList.remove('hidden');

        let friendly = err?.message || 'Error inesperado al generar el archivo.';
        if (err?.isTimeout) {
          friendly = `El servidor superó el límite de ${timeoutMinutes} minutos sin responder. Puedes reintentar o reducir los filtros aplicados.`;
        }
        if (errorMsgEl) errorMsgEl.textContent = friendly;

        if (cancelBtn) cancelBtn.textContent = 'Cerrar';
        if (retryBtn) {
          retryBtn.classList.remove('hidden');
          retryBtn.classList.add('inline-flex');
        }
      };

      const resetForAttempt = () => {
        startedAt = Date.now();
        currentPhase = 'generating';
        userCancelled = false;

        if (timerEl) timerEl.textContent = '00:00';
        if (iconWrapEl) {
          iconWrapEl.classList.remove('bg-red-50', 'text-red-600', 'bg-emerald-50', 'text-emerald-600');
          iconWrapEl.classList.add('bg-blue-50', 'text-electric-blue');
        }
        if (iconEl) {
          iconEl.classList.add('animate-spin');
          iconEl.textContent = 'progress_activity';
        }
        if (barEl) {
          barEl.classList.remove('bg-red-500', 'bg-emerald-600');
          barEl.classList.add('bg-electric-blue');
        }
        if (detailEl) {
          delete detailEl.dataset.streaming;
          detailEl.textContent = '';
        }
        if (hintBoxEl) {
          hintBoxEl.classList.add('hidden');
          hintBoxEl.classList.remove('flex');
        }
        if (errorBoxEl) errorBoxEl.classList.add('hidden');
        if (cancelBtn) cancelBtn.textContent = 'Cancelar';
        if (retryBtn) {
          retryBtn.classList.add('hidden');
          retryBtn.classList.remove('inline-flex');
        }

        setBar(5);
        syncSteps(0);
        if (stageTextEl) stageTextEl.textContent = orderedStages[0].label;

        clearInterval(tickInterval);
        tickInterval = setInterval(updateUiFromTick, 500);
      };

      const executeAttempt = async () => {
        resetForAttempt();
        controller = new AbortController();

        try {
          const result = await task({ signal: controller.signal, onProgress });
          if (settled || userCancelled) return;
          settled = true;

          clearInterval(tickInterval);
          syncSteps(orderedStages.length);
          setBar(100);
          if (stageTextEl) stageTextEl.textContent = '¡Archivo listo! Iniciando descarga...';
          if (iconWrapEl) {
            iconWrapEl.classList.remove('bg-blue-50', 'text-electric-blue');
            iconWrapEl.classList.add('bg-emerald-50', 'text-emerald-600');
          }
          if (iconEl) {
            iconEl.classList.remove('animate-spin');
            iconEl.textContent = 'check_circle';
          }
          if (barEl) {
            barEl.classList.remove('bg-electric-blue');
            barEl.classList.add('bg-emerald-600');
          }

          const totalSeconds = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
          setTimeout(() => {
            cleanup();
            resolve({ result, elapsedSeconds: totalSeconds });
          }, 450);
        } catch (err) {
          if (settled) return;
          if (userCancelled || err?.isAborted) {
            settled = true;
            cleanup();
            const cancelErr = new Error('Generación cancelada por el usuario.');
            cancelErr.isAborted = true;
            reject(cancelErr);
            return;
          }
          showErrorState(err);
        }
      };

      const handleCancelOrClose = () => {
        if (settled) return;
        // Si está en pantalla de error, cerrar rechaza con el último error sin decir "cancelado"
        const inErrorView = errorBoxEl && !errorBoxEl.classList.contains('hidden');
        if (inErrorView) {
          settled = true;
          cleanup();
          const closeErr = new Error(errorMsgEl?.textContent || 'No se pudo completar el proceso.');
          closeErr.alreadyReported = true;
          reject(closeErr);
          return;
        }

        userCancelled = true;
        if (controller) controller.abort();
      };

      cancelBtn?.addEventListener('click', handleCancelOrClose);
      retryBtn?.addEventListener('click', () => {
        if (!settled) executeAttempt();
      });
      dialog.addEventListener('cancel', (e) => {
        e.preventDefault();
        handleCancelOrClose();
      });

      dialog.showModal();
      executeAttempt();
    });
  }
}
