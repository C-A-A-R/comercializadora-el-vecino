/**
 * Componente reutilizable de paginación conectado a StandardResultsSetPagination del backend Django.
 */
export const Pagination = {
  render({
    currentPage = 1,
    totalPages = 1,
    totalItems = 0,
    pageSize = 12,
    itemLabel = 'registros',
    pageSizeOptions = [12, 24, 48, 60]
  }) {
    if (!totalItems || totalItems <= 0) return '';

    const startItem = (currentPage - 1) * pageSize + 1;
    const endItem = Math.min(currentPage * pageSize, totalItems);

    const pages = [];
    const maxVisible = 5;
    let startPage = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    let endPage = Math.min(totalPages, startPage + maxVisible - 1);
    if (endPage - startPage + 1 < maxVisible) {
      startPage = Math.max(1, endPage - maxVisible + 1);
    }

    if (startPage > 1) {
      pages.push(1);
      if (startPage > 2) pages.push('...');
    }
    for (let p = startPage; p <= endPage; p++) {
      pages.push(p);
    }
    if (endPage < totalPages) {
      if (endPage < totalPages - 1) pages.push('...');
      pages.push(totalPages);
    }

    return `
      <div class="bg-white px-4 py-3 rounded-xl border border-slate-border shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div class="flex items-center gap-3 text-xs text-gray-600">
          <span>
            Mostrando <strong class="text-deep-obsidian">${startItem}–${endItem}</strong> de <strong class="text-deep-obsidian">${totalItems}</strong> ${itemLabel}
          </span>
          <select class="pagination-page-size px-2 py-1 bg-slate-surface border border-slate-border rounded-lg text-xs font-semibold text-gray-700 focus:outline-none focus:ring-2 focus:ring-electric-blue cursor-pointer">
            ${pageSizeOptions.map(size => `
              <option value="${size}" ${pageSize === size ? 'selected' : ''}>${size} / pág</option>
            `).join('')}
          </select>
        </div>

        <div class="flex items-center gap-1 flex-wrap justify-center">
          <button
            type="button"
            data-page="${currentPage - 1}"
            ${currentPage <= 1 ? 'disabled' : ''}
            class="pagination-nav-btn px-2.5 py-1.5 rounded-lg border border-slate-border text-xs font-semibold transition flex items-center gap-1 ${currentPage <= 1 ? 'text-gray-300 bg-gray-50 cursor-not-allowed' : 'text-gray-700 hover:bg-slate-surface cursor-pointer'}"
          >
            <span class="material-symbols-outlined text-sm">chevron_left</span>
            Anterior
          </button>

          ${pages.map(p => p === '...'
            ? '<span class="px-2 text-xs text-gray-400">...</span>'
            : `<button
                type="button"
                data-page="${p}"
                class="pagination-nav-btn min-w-[32px] h-8 px-2 rounded-lg text-xs font-bold transition cursor-pointer ${p === currentPage
                  ? 'bg-electric-blue text-white shadow-sm'
                  : 'text-gray-700 hover:bg-slate-surface border border-slate-border'}"
              >${p}</button>`
          ).join('')}

          <button
            type="button"
            data-page="${currentPage + 1}"
            ${currentPage >= totalPages ? 'disabled' : ''}
            class="pagination-nav-btn px-2.5 py-1.5 rounded-lg border border-slate-border text-xs font-semibold transition flex items-center gap-1 ${currentPage >= totalPages ? 'text-gray-300 bg-gray-50 cursor-not-allowed' : 'text-gray-700 hover:bg-slate-surface cursor-pointer'}"
          >
            Siguiente
            <span class="material-symbols-outlined text-sm">chevron_right</span>
          </button>
        </div>
      </div>
    `;
  },

  bind(container, { currentPage = 1, onPageChange, onPageSizeChange }) {
    if (!container) return;

    container.querySelectorAll('.pagination-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.disabled) return;
        const targetPage = parseInt(btn.dataset.page, 10);
        if (targetPage && targetPage !== currentPage && typeof onPageChange === 'function') {
          onPageChange(targetPage);
        }
      });
    });

    const sizeSelect = container.querySelector('.pagination-page-size');
    sizeSelect?.addEventListener('change', (e) => {
      const nextSize = parseInt(e.target.value, 10) || 12;
      if (typeof onPageSizeChange === 'function') {
        onPageSizeChange(nextSize);
      }
    });
  }
};
