document.addEventListener('DOMContentLoaded', async () => {
  if (window.Navbar) window.Navbar.mount('#navbar-mount', 'promociones');
  if (window.Footer) window.Footer.mount('#footer-mount', 'promociones');

  const params = new URLSearchParams(window.location.search);
  const promoId = params.get('id');
  const loading = document.getElementById('promoDetailLoading');
  const content = document.getElementById('promoDetailContent');
  const error = document.getElementById('promoDetailError');

  function escapeHtml(value) {
    return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  function findPromotion(promotions, requestedId) {
    if (!requestedId) return null;
    return promotions.find(p =>
      String(p.id) === requestedId ||
      String(p.rawId) === requestedId ||
      String(p.id).replace(/^(combo|discount)-/, '') === requestedId
    ) || null;
  }

  function showError() {
    if (loading) loading.style.display = 'none';
    if (content) content.style.display = 'none';
    if (error) error.style.display = 'flex';
  }

  async function loadPromotion() {
    if (!promoId) return showError();

    try {
      const promotions = window.ProductApi?.getAllPromotions
        ? await window.ProductApi.getAllPromotions()
        : [];
      const promotion = findPromotion(Array.isArray(promotions) ? promotions : [], promoId);
      if (!promotion) return showError();
      renderPromotion(promotion);
    } catch (loadError) {
      console.error('[promociones-detalle.js] Error cargando promoción:', loadError);
      showError();
    }
  }

  function renderPromotion(promotion) {
    const isCombo = Boolean(promotion.isCombo || promotion.type === 'combo');
    const items = Array.isArray(promotion.items) ? promotion.items : [];
    const title = promotion.title || promotion.name || (isCombo ? 'Combo Promocional' : 'Promoción Especial');
    const description = promotion.description || promotion.tagline || '';
    const image = promotion.image || '';
    if (loading) loading.style.display = 'none';
    if (content) content.style.display = 'block';
    document.title = `${title} — Comercializadora EL VECINO`;
    document.getElementById('promoBreadcrumb').textContent = title;
    document.getElementById('promoDetailTitle').textContent = title;
    document.getElementById('promoDetailDescription').textContent =
      description || 'Oferta vigente disponible para cotización directa de bodega.';
    document.getElementById('promoDetailType').textContent =
      isCombo ? 'Combo y paquete especial' : 'Producto con descuento';
    document.getElementById('promoDetailBadge').textContent =
      promotion.badge || (isCombo ? 'COMBO ESTRELLA' : 'REBAJA FLASH');

    const mainImage = document.getElementById('promoDetailImage');
    const noImage = document.getElementById('promoDetailNoImage');
    if (image) {
      mainImage.src = image;
      mainImage.alt = title;
      mainImage.style.display = 'block';
      noImage.style.display = 'none';
      mainImage.onerror = () => {
        mainImage.style.display = 'none';
        noImage.style.display = 'flex';
      };
    } else {
      mainImage.style.display = 'none';
      noImage.style.display = 'flex';
    }

    let savingsPercentage = isCombo
      ? Number(promotion.savings_percentage || 0)
      : (promotion.discounted_type === 'percentage' ? Number(promotion.discounted_value || 0) : 0);
    const savingsText = document.getElementById('promoSavingsText');
    if (savingsText) {
      savingsText.textContent = savingsPercentage > 0
        ? `${Number(savingsPercentage.toFixed(2))}% de descuento`
        : 'Beneficio especial';
    }

    const includedText = items.map(item => item.name).filter(Boolean).join(', ');
    const quoteMessage = isCombo
      ? `¡Hola Comercializadora El Vecino! Me interesa cotizar el combo: ${title}. Incluye: ${includedText || 'equipos seleccionados'}.`
      : `¡Hola Comercializadora El Vecino! Me interesa solicitar cotización con descuento para: ${promotion.productName || title}. Descuento: ${savingsPercentage > 0 ? savingsPercentage + '%' : 'especial'}.`;
    document.getElementById('btnPromoWhatsapp').href =
      `https://wa.me/${window.CONFIG?.whatsappNumber || '573001234567'}?text=${encodeURIComponent(quoteMessage)}`;

    document.getElementById('promoIncludedEyebrow').textContent =
      isCombo ? 'Equipos incluidos en el paquete' : 'Producto en rebaja';
    document.getElementById('promoIncludedTitle').textContent =
      isCombo ? 'Todos los productos del combo' : 'Detalle de la promoción';
    document.getElementById('promoIncludedCount').textContent =
      `${items.length} ${items.length === 1 ? 'producto' : 'productos'}`;

    const grid = document.getElementById('promoIncludedGrid');
    if (!items.length) {
      grid.innerHTML = `
        <div class="promo-included-card">
          <div class="promo-included-image-wrap"><span class="material-symbols-outlined text-electric-blue">inventory_2</span></div>
          <div class="promo-included-info">
            <span class="promo-included-name">${escapeHtml(promotion.productName || title)}</span>
            <span class="promo-included-meta">Cotiza disponibilidad con el asesor</span>
          </div>
        </div>`;
    } else {
      grid.innerHTML = items.map(item => {
        const itemName = item.name || 'Producto incluido';
        const itemImage = item.image || image;
        const quantity = Number(item.quantity || 1);
        const returnUrl = `${window.location.pathname}${window.location.search}`;
        const productUrl = `../product/detail.html?id=${encodeURIComponent(item.id)}&fromPromo=${encodeURIComponent(returnUrl)}`;
        return `
          <a class="promo-included-card" href="${productUrl}" title="Ver detalle de ${escapeHtml(itemName)}">
            <div class="promo-included-image-wrap">
              ${itemImage
                ? `<img class="promo-included-image" src="${escapeHtml(itemImage)}" alt="${escapeHtml(itemName)}" loading="lazy">`
                : '<span class="material-symbols-outlined text-electric-blue">inventory_2</span>'}
            </div>
            <div class="promo-included-info">
              <span class="promo-included-name">${escapeHtml(itemName)}</span>
              <span class="promo-included-meta">${quantity > 1 ? `Cantidad: ${quantity}` : 'Disponible en bodega'}</span>
            </div>
          </a>`;
      }).join('');
    }

    setupFullscreen(image, title);
  }

  function setupFullscreen(image, title) {
    const modal = document.getElementById('promoFullscreenModal');
    const fullscreenImage = document.getElementById('promoFullscreenImage');
    document.getElementById('btnPromoFullscreen').onclick = () => {
      if (!image) return;
      fullscreenImage.src = image;
      fullscreenImage.alt = title;
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';
    };
    const close = () => {
      modal.classList.remove('open');
      modal.style.display = 'none';
      document.body.style.overflow = '';
    };
    document.getElementById('btnPromoFullscreenClose').onclick = close;
    modal.addEventListener('click', event => {
      if (event.target === modal) close();
    });
  }

  loadPromotion();
});
