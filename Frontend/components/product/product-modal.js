/**
 * product-modal.js - Quick technical view modal for product inspection
 */

const ProductModal = {
  backdrop: null,

  init() {
    if (this.backdrop) return;
    this.backdrop = document.createElement('div');
    this.backdrop.className = 'product-modal-backdrop';
    this.backdrop.id = 'productModalBackdrop';

    this.backdrop.innerHTML = `
      <div class="product-modal-dialog">
        <button class="btn-close-product-modal" id="btnCloseProductModal" type="button" aria-label="Cerrar">
          <span class="material-symbols-outlined text-[20px]">close</span>
        </button>
        <div id="productModalContent">
          <!-- Rendered dynamically -->
        </div>
      </div>
    `;

    document.body.appendChild(this.backdrop);
    this.bindEvents();
  },

  async open(productId) {
    this.init();

    let product = null;
    if (window.ProductApi && typeof window.ProductApi.getProductById === 'function') {
      try {
        product = await window.ProductApi.getProductById(productId);
      } catch (e) {
        console.warn('[ProductModal] Error obteniendo producto del backend:', e);
      }
    } else if (window.ProductService) {
      product = await window.ProductService.getById(productId);
    }
    if (!product) {
      const all = window.Storage?.getProducts() || [];
      product = all.find(p => String(p.id) === String(productId));
    }

    if (!product) {
      console.error(`[ProductModal] Producto ${productId} no encontrado.`);
      return;
    }

    product = window.Api?.normalizeProduct ? window.Api.normalizeProduct(product) : product;

    const content = document.getElementById('productModalContent');
    let detailUrl = `detail.html?id=${product.id}`;
    if (window.location.pathname.includes('/client/modules/product/')) {
      detailUrl = `detail.html?id=${product.id}`;
    } else if (window.location.pathname.includes('/client/modules/')) {
      detailUrl = `../product/detail.html?id=${product.id}`;
    } else {
      detailUrl = `./client/modules/product/detail.html?id=${product.id}`;
    }

    const hasPrice = Number(product.price) > 0;
    const formatFn = typeof window.CONFIG?.formatCurrency === 'function'
      ? (val) => window.CONFIG.formatCurrency(val)
      : (val) => `$ ${Number(val || 0).toLocaleString('es-CO')}`;
    const formattedPrice = hasPrice ? formatFn(product.price) : '';
    const formattedOldPrice = (hasPrice && Number(product.originalPrice) > 0) ? formatFn(product.originalPrice) : null;
    const waUrl = window.OrderService?.buildDirectProductQuoteUrl(product) || '#';

    const specsHtml = (product.specs || []).map(spec => {
      let text = '';
      if (typeof spec === 'object' && spec !== null) {
        text = `${spec.label || spec.name || 'Especificación'}: ${spec.value || ''}`;
      } else {
        text = String(spec);
      }
      return `
        <li class="product-modal-spec-row">
          <span class="material-symbols-outlined">verified</span>
          <span>${text}</span>
        </li>
      `;
    }).join('');

    content.innerHTML = `
      <div class="product-modal-grid">
        <div class="product-modal-gallery" style="display: flex; flex-direction: column; align-items: center;">
          ${product.badge ? `<span class="product-card-badge">${product.badge}</span>` : ''}
          ${product.image ? `
            <img class="product-modal-img" src="${product.image}" alt="${product.name}" onerror="this.style.display='none'; if(this.nextElementSibling) this.nextElementSibling.style.display='flex';">
            <div class="no-img-placeholder" style="display: none; height: 260px; width: 100%; align-items: center; justify-content: center; flex-direction: column; background: rgba(15, 23, 42, 0.6); border-radius: 8px; color: var(--text-muted);">
              <span class="material-symbols-outlined" style="font-size: 56px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${product.icon || 'inventory_2'}</span>
              <span style="font-size: 12px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen Registrada</span>
            </div>
          ` : `
            <div class="no-img-placeholder" style="display: flex; height: 260px; width: 100%; align-items: center; justify-content: center; flex-direction: column; background: rgba(15, 23, 42, 0.6); border-radius: 8px; color: var(--text-muted);">
              <span class="material-symbols-outlined" style="font-size: 56px; color: var(--color-electric-blue, #00f0ff); opacity: 0.6;">${product.icon || 'inventory_2'}</span>
              <span style="font-size: 12px; margin-top: 6px; letter-spacing: 0.05em;">Sin Imagen Registrada</span>
            </div>
          `}
          <div class="mt-4 flex items-center gap-2 text-xs text-on-surface-variant">
            <span class="w-2 h-2 rounded-full bg-neon-cyan animate-pulse"></span>
            <span>Verificado en Bodega Central</span>
          </div>
        </div>

        <div class="product-modal-details">
          <div>
            <div class="flex items-center justify-between text-xs text-outline mb-1">
              <span class="font-bold text-electric-blue uppercase">${product.categoryName || product.category || 'Equipo'}</span>
            </div>
            <h2 class="font-headline-md text-headline-md text-deep-obsidian font-bold tracking-tight">
              ${product.name}
            </h2>
            <p class="text-sm text-on-surface-variant mt-2 leading-relaxed">
              ${product.description || 'Equipo técnico sellado de fábrica con respaldo legal y garantía comercial.'}
            </p>

            <ul class="product-modal-specs-list">
              ${specsHtml}
            </ul>

            <div class="p-3 rounded-xl bg-slate-surface text-xs text-deep-obsidian flex items-center gap-2">
              <span class="material-symbols-outlined text-electric-blue text-[18px]">verified_user</span>
              <span><strong>Garantía Oficial:</strong> ${product.warranty || 'Garantía directa de fábrica + Factura DIAN'}</span>
            </div>
          </div>

          <div>
            <div class="product-modal-pricing">
              ${hasPrice ? `
                <span class="product-modal-price-main">${formattedPrice}</span>
                ${formattedOldPrice ? `<span class="product-card-old-price text-base">${formattedOldPrice}</span>` : ''}
              ` : `
                <span class="product-modal-price-consult">
                  <span class="material-symbols-outlined">sell</span>
                  <span>Precio mayorista a consultar por WhatsApp</span>
                </span>
              `}
            </div>

            <div class="product-modal-actions">
              <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn-card-quote product-modal-btn-wa" onclick="ProductCard.trackQuote('${product.id}')">
                <span class="material-symbols-outlined">chat</span>
                <span>Cotizar WhatsApp</span>
              </a>
              <button
                class="btn-product-modal-cart"
                type="button"
                onclick="ProductModal.addToCart('${product.id}')"
              >
                <span class="material-symbols-outlined">add_shopping_cart</span>
                <span>Añadir a Cotización</span>
              </button>
            </div>

            <div class="mt-4 text-center">
              <a href="${detailUrl}" class="text-xs text-electric-blue font-bold hover:underline">
                Ver ficha técnica completa e información de ingeniería &rarr;
              </a>
            </div>
          </div>
        </div>
      </div>
    `;

    requestAnimationFrame(() => {
      this.backdrop.classList.add('open');
      document.body.style.overflow = 'hidden';
    });
  },

  close() {
    if (!this.backdrop) return;
    this.backdrop.classList.remove('open');
    document.body.style.overflow = '';
  },

  addToCart(productId) {
    ProductCard.addToQuote(productId);
    this.close();
  },

  bindEvents() {
    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) this.close();
    });

    const btnClose = document.getElementById('btnCloseProductModal');
    if (btnClose) btnClose.addEventListener('click', () => this.close());
  }
};

if (typeof window !== 'undefined') {
  window.ProductModal = ProductModal;
}

