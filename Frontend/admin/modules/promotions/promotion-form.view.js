import { ProductService } from '../../services/product.service.js';
import { PromotionService } from '../../services/promotion.service.js';
import { Toast } from '../../components/ui/Toast.js';

export const PromotionFormView = {
  products: [],
  selectedProduct: null,
  currentPromo: null,
  previewImageUrl: '',
  imageFile: null,

  // Helper para formatear Date en formato local para <input type="datetime-local"> (YYYY-MM-DDTHH:mm)
  formatDateTimeLocal(dateInput) {
    const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },

  // Helper para leer archivo como Base64
  readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  async render(promoId = null) {
    const isEdit = Boolean(promoId);
    this.imageFile = null;
    this.selectedProduct = null;
    this.previewImageUrl = '';
    const nowMs = Date.now();
    let promo = {
      name: '',
      product_id: '',
      discount_type: 'percentage',
      discount_value: 10,
      description: '',
      is_active: true,
      // 1 minuto atrás en hora local para que la promoción quede vigente de inmediato al guardar
      start_date: this.formatDateTimeLocal(new Date(nowMs - 60 * 1000)),
      end_date: this.formatDateTimeLocal(new Date(nowMs + 30 * 86400000)),
      image: null
    };

    if (isEdit) {
      try {
        const data = await PromotionService.getById(promoId);
        if (data) {
          const toLocalInput = (val, fallback) => {
            if (!val) return fallback;
            const formatted = this.formatDateTimeLocal(val);
            return formatted || fallback;
          };
          promo = {
            ...promo,
            ...data,
            product_id: data.product?.id || data.product_id || '',
            discount_type: data.discount_type || data.discounted_type || 'percentage',
            discount_value: data.discount_value !== undefined ? data.discount_value : (data.discounted_value || 10),
            start_date: toLocalInput(data.start_date, promo.start_date),
            end_date: toLocalInput(data.end_date, promo.end_date)
          };
          this.previewImageUrl = data.image || data.image_url || '';
        }
      } catch (err) {
        console.error('[PromotionFormView] Error al cargar promoción para edición:', err);
        Toast.show('Error al cargar datos de la promoción', 'error');
      }
    }

    this.currentPromo = promo;

    return `
      <div class="max-w-4xl mx-auto space-y-6">
        <div class="flex items-center justify-between">
          <div>
            <div class="flex items-center gap-2 mb-1">
              <span class="text-xs font-bold uppercase tracking-wider text-electric-blue bg-blue-50 px-2.5 py-0.5 rounded-md border border-blue-100">
                Promociones & Ofertas
              </span>
              <span class="text-xs text-gray-400">/</span>
              <span class="text-xs font-semibold text-gray-500">${isEdit ? 'Editar Campaña' : 'Nueva Campaña'}</span>
            </div>
            <h1 class="text-2xl font-bold text-deep-obsidian font-display">
              ${isEdit ? 'Editar Promoción' : 'Crear Nueva Promoción'}
            </h1>
            <p class="text-sm text-gray-500">Configure una oferta destacada con descuento porcentual o valor fijo para un producto.</p>
          </div>
          <a href="#/promotions" class="px-4 py-2 border border-slate-border text-gray-600 rounded-lg text-xs font-bold hover:bg-slate-surface transition flex items-center gap-1">
            ← Volver a Promociones
          </a>
        </div>

        <form id="promo-form" novalidate class="bg-white p-6 rounded-2xl shadow-sm border border-slate-border space-y-6">
          <input type="hidden" id="promo-id" value="${promoId || ''}">

          <div class="grid grid-cols-1 md:grid-cols-2 gap-5">
            <!-- Nombre de la Promoción -->
            <div class="space-y-1.5 md:col-span-2">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Nombre de la Promoción *</label>
              <input 
                type="text" 
                id="promo-name" 
                required 
                class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm focus:ring-2 focus:ring-electric-blue outline-none" 
                placeholder="Ej: Semana de Descuentos en Línea Blanca o Especial Smart TVs" 
                value="${String(promo.name || '').replace(/"/g, '&quot;')}"
              />
            </div>

            <!-- Seleccionar Producto -->
            <div class="space-y-1.5 md:col-span-2">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Producto en Promoción *</label>
              <input id="promo-product-id" list="promo-product-options" required autocomplete="off" placeholder="Buscar producto por nombre o SKU..." class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm bg-white focus:ring-2 focus:ring-electric-blue outline-none" />
              <datalist id="promo-product-options"></datalist>
            </div>

            <!-- IMAGEN DE LA PROMOCIÓN (SUBIDA O AUTO DEL PRODUCTO) -->
            <div class="space-y-1.5 md:col-span-2">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Imagen de la Promoción / Producto</label>
              <div class="flex items-start gap-6">
                <div id="promo-image-preview-container" class="w-28 h-28 border-2 border-dashed border-slate-border rounded-xl flex items-center justify-center bg-gray-50 overflow-hidden flex-shrink-0">
                  ${this.previewImageUrl 
                    ? `<img src="${this.previewImageUrl}" class="w-full h-full object-cover" />` 
                    : '<span class="text-gray-400 text-xs text-center px-2">Vista previa</span>'}
                </div>
                <div class="flex-1 space-y-2">
                  <input type="file" id="promo-image-file" accept="image/*" class="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-blue-50 file:text-electric-blue hover:file:bg-blue-100 cursor-pointer" />
                  <p class="text-xs text-gray-500">Se usará automáticamente la foto del producto o puede subir un banner promocional exclusivo.</p>
                  <button type="button" id="btn-remove-promo-image" class="text-xs text-red-500 hover:text-red-700 underline ${this.previewImageUrl ? '' : 'hidden'}">Restablecer a imagen del producto</button>
                </div>
              </div>
            </div>

            <!-- TIPO DE DESCUENTO -->
            <div class="space-y-1.5">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Tipo de Descuento *</label>
              <select id="promo-discount-type" required class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm bg-white focus:ring-2 focus:ring-electric-blue outline-none cursor-pointer">
                <option value="percentage" ${promo.discount_type === 'percentage' ? 'selected' : ''}>Porcentaje (%)</option>
                <option value="fixed" ${promo.discount_type === 'fixed' ? 'selected' : ''}>Valor Fijo ($ USD)</option>
              </select>
            </div>

            <!-- VALOR DEL DESCUENTO -->
            <div class="space-y-1.5">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Valor del Descuento *</label>
              <div class="relative">
                <input 
                  type="number" 
                  id="promo-discount-value" 
                  required 
                  min="0" 
                  step="0.01" 
                  class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm font-bold text-deep-obsidian focus:ring-2 focus:ring-electric-blue outline-none pr-12" 
                  placeholder="${promo.discount_type === 'percentage' ? '15' : '50.00'}" 
                  value="${promo.discount_value || ''}"
                />
                <span id="promo-discount-suffix" class="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-black text-gray-500">
                  ${promo.discount_type === 'percentage' ? '%' : 'USD'}
                </span>
              </div>
            </div>

            <!-- Panel de Cálculo de Precio en Vivo -->
            <div class="md:col-span-2 bg-gradient-to-r from-blue-50 to-indigo-50/50 p-4 rounded-xl border border-blue-200/60 space-y-2">
              <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-center sm:text-left">
                <div>
                  <span class="text-[10px] font-bold uppercase text-gray-400 block tracking-wider">Precio Original</span>
                  <span id="promo-calc-original" class="text-base font-bold text-gray-700">$0.00 USD</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-gray-400 block tracking-wider">Descuento Aplicado</span>
                  <span id="promo-calc-discount" class="text-base font-bold text-amber-600">0%</span>
                </div>
                <div>
                  <span class="text-[10px] font-bold uppercase text-electric-blue block tracking-wider">Precio Final en Oferta</span>
                  <span id="promo-calc-final" class="text-lg font-black text-electric-blue">$0.00 USD</span>
                </div>
              </div>
            </div>

            <!-- Estado Inicial -->
            <div class="space-y-1.5 flex items-center md:col-span-2 pt-1">
              <label class="flex items-center gap-2 cursor-pointer text-xs font-bold text-gray-700">
                <input type="checkbox" id="promo-active" ${promo.is_active ? 'checked' : ''} class="w-4 h-4 text-electric-blue rounded border-gray-300" />
                <span>Publicar promoción como Activa en el Catálogo</span>
              </label>
            </div>

            <!-- Descripción de la Oferta -->
            <div class="space-y-1.5 md:col-span-2">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Detalles de la Promoción</label>
              <textarea 
                id="promo-description" 
                rows="2" 
                class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm focus:ring-2 focus:ring-electric-blue outline-none" 
                placeholder="Especifique los términos de la promoción (ej. incluye transporte o instalación básica)..."
              >${promo.description || ''}</textarea>
            </div>

            <!-- Fechas de Vigencia -->
            <div class="space-y-1.5">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Fecha de Inicio *</label>
              <input type="datetime-local" id="promo-start" required class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm outline-none focus:ring-2 focus:ring-electric-blue" value="${promo.start_date || ''}" />
            </div>

            <div class="space-y-1.5">
              <label class="block text-xs font-bold text-gray-700 uppercase tracking-wider">Fecha de Fin (Vencimiento) *</label>
              <input type="datetime-local" id="promo-end" required class="w-full px-3.5 py-2.5 border border-slate-border rounded-xl text-sm outline-none focus:ring-2 focus:ring-electric-blue" value="${promo.end_date || ''}" />
            </div>
          </div>

          <div class="flex justify-end gap-3 pt-4 border-t border-slate-border">
            <a href="#/promotions" class="px-4 py-2 text-xs font-bold rounded-xl border border-slate-border text-gray-600 hover:bg-slate-100 transition">Cancelar</a>
            <button type="submit" id="btn-save-promo" class="px-5 py-2.5 text-xs font-bold bg-electric-blue text-white rounded-xl hover:bg-blue-700 transition shadow-sm cursor-pointer">
              ${isEdit ? 'Actualizar Promoción' : 'Guardar Promoción'}
            </button>
          </div>
        </form>
      </div>
    `;
  },

  async bindEvents() {
    const productSelect = document.getElementById('promo-product-id');
    const form = document.getElementById('promo-form');

    const normalizeSearch = (str) =>
      String(str || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    const formatOptionLabel = (p) => {
      const price = Number(p.price_usd || (p.price ? p.price / 4200 : 0)).toFixed(2);
      return `${p.id}|${p.name || p.product_name || ''}${p.brand ? ` (${p.brand})` : ''} | ${p.sku || p.barcode || 'Sin SKU'} - $${price} USD`;
    };

    // Precargar producto si ya existe en currentPromo
    if (this.currentPromo?.product_id && this.currentPromo?.product) {
      this.selectedProduct = this.currentPromo.product;
      if (productSelect && !productSelect.value) {
        productSelect.value = formatOptionLabel(this.currentPromo.product);
      }
    }

    const resolveProduct = (rawValue) => {
      const value = (rawValue || '').trim();
      if (!value) return null;
      const norm = normalizeSearch(value);

      // 1. Coincidencia exacta por ID desde el formato "ID|..."
      const idFromValue = value.includes('|') ? value.split('|')[0].trim() : null;
      if (idFromValue) {
        const byId = this.products.find(p => String(p.id) === String(idFromValue));
        if (byId) return byId;
        if (this.selectedProduct && String(this.selectedProduct.id) === String(idFromValue)) {
          return this.selectedProduct;
        }
      }

      // 2. Coincidencia exacta por nombre, SKU, código de barras o etiqueta completa
      const exact = this.products.find(p =>
        normalizeSearch(p.name || p.product_name) === norm ||
        normalizeSearch(p.sku) === norm ||
        normalizeSearch(p.barcode) === norm ||
        normalizeSearch(formatOptionLabel(p)) === norm
      );
      if (exact) return exact;

      // 3. Coincidencia parcial insensible a acentos
      return this.products.find(p => {
        const haystack = normalizeSearch(
          `${p.name || p.product_name || ''} ${p.brand || ''} ${p.sku || ''} ${p.barcode || ''} ${p.subcategory || ''}`
        );
        return haystack.includes(norm);
      }) || null;
    };

    const updateCalculations = () => {
      const rawValue = (productSelect?.value || '').trim();
      const prod = resolveProduct(rawValue);
      this.selectedProduct = prod || null;

      const origEl = document.getElementById('promo-calc-original');
      const discEl = document.getElementById('promo-calc-discount');
      const finalEl = document.getElementById('promo-calc-final');
      const previewImg = document.getElementById('promo-image-preview-container');

      const origPrice = Number(prod?.price_usd || (prod?.price ? prod.price / 4200 : 0)) || 0;
      const type = document.getElementById('promo-discount-type')?.value || 'percentage';
      const val = parseFloat(document.getElementById('promo-discount-value')?.value) || 0;

      let discountAmount = 0;
      if (type === 'percentage') {
        discountAmount = (origPrice * val) / 100;
        if (discEl) discEl.textContent = `${val}% OFF (-$${discountAmount.toFixed(2)} USD)`;
      } else {
        discountAmount = val;
        if (discEl) discEl.textContent = `-$${discountAmount.toFixed(2)} USD`;
      }

      const finalPrice = Math.max(0, origPrice - discountAmount);

      if (origEl) origEl.textContent = `$${origPrice.toFixed(2)} USD`;
      if (finalEl) finalEl.textContent = `$${finalPrice.toFixed(2)} USD`;

      // Si no hay imagen personalizada subida, usar la del producto
      if (!this.previewImageUrl && prod && previewImg) {
        const prodImg = (prod.images && prod.images[0]?.image) || prod.product_image || '';
        if (prodImg) {
          previewImg.innerHTML = `<img src="${prodImg}" class="w-full h-full object-cover" />`;
        }
      }
    };

    productSelect?.addEventListener('change', updateCalculations);
    productSelect?.addEventListener('input', updateCalculations);

    // Tipo de descuento (actualizar sufijo y cálculos)
    const discountTypeSelect = document.getElementById('promo-discount-type');
    const discountSuffix = document.getElementById('promo-discount-suffix');
    const discountValInput = document.getElementById('promo-discount-value');

    discountTypeSelect?.addEventListener('change', (e) => {
      if (e.target.value === 'percentage') {
        if (discountSuffix) discountSuffix.textContent = '%';
        if (discountValInput) {
          discountValInput.max = '100';
          discountValInput.placeholder = '15';
        }
      } else {
        if (discountSuffix) discountSuffix.textContent = 'USD';
        if (discountValInput) {
          discountValInput.removeAttribute('max');
          discountValInput.placeholder = '50.00';
        }
      }
      updateCalculations();
    });

    discountValInput?.addEventListener('input', updateCalculations);

    // Preview inicial si hay producto seleccionado
    updateCalculations();

    // Archivo de imagen de la promo
    const imageInput = document.getElementById('promo-image-file');
    const previewContainer = document.getElementById('promo-image-preview-container');
    const btnRemoveImg = document.getElementById('btn-remove-promo-image');

    imageInput?.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (file) {
        try {
          const base64 = await this.readFileAsBase64(file);
          this.previewImageUrl = base64;
          this.imageFile = file;
          if (previewContainer) previewContainer.innerHTML = `<img src="${base64}" class="w-full h-full object-cover" />`;
          btnRemoveImg?.classList.remove('hidden');
        } catch (err) {
          Toast.show('Error al procesar la imagen', 'error');
        }
      }
    });

    btnRemoveImg?.addEventListener('click', () => {
      this.previewImageUrl = '';
      this.imageFile = null;
      if (imageInput) imageInput.value = '';
      btnRemoveImg.classList.add('hidden');
      updateCalculations();
    });

    // Submit del formulario (enlazado ANTES de listAll para nunca quedar bloqueado)
    form?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const id = document.getElementById('promo-id')?.value;
      const rawProductValue = (productSelect?.value || '').trim();
      const prod = resolveProduct(rawProductValue);
      const prodId = prod?.id;
      const name = (document.getElementById('promo-name')?.value || '').trim();
      const discType = document.getElementById('promo-discount-type')?.value || 'percentage';
      const discVal = parseFloat(document.getElementById('promo-discount-value')?.value);
      const startVal = document.getElementById('promo-start')?.value || '';
      const endVal = document.getElementById('promo-end')?.value || '';

      if (!name) {
        Toast.show('Debe indicar un nombre para la promoción', 'warning');
        return;
      }

      if (!prodId) {
        Toast.show('Seleccione un producto válido para la promoción', 'error');
        return;
      }

      if (isNaN(discVal) || discVal <= 0) {
        Toast.show('Indique un valor de descuento válido mayor a 0', 'error');
        return;
      }

      if (discType === 'percentage' && discVal > 100) {
        Toast.show('El porcentaje de descuento no puede ser mayor a 100%', 'error');
        return;
      }

      if (!startVal || !endVal) {
        Toast.show('Debe indicar fecha de inicio y vencimiento de la promoción', 'warning');
        return;
      }

      const startDateObj = new Date(startVal);
      const endDateObj = new Date(endVal);
      if (Number.isNaN(startDateObj.getTime()) || Number.isNaN(endDateObj.getTime())) {
        Toast.show('Las fechas de la promoción no son válidas', 'error');
        return;
      }
      if (endDateObj < startDateObj) {
        Toast.show('La fecha de fin debe ser posterior a la fecha de inicio', 'error');
        return;
      }

      const shouldBeActive = Boolean(document.getElementById('promo-active')?.checked);
      let effectiveStart = startDateObj;
      let effectiveEnd = endDateObj;
      const nowObj = new Date();

      // Si el administrador desmarca "Publicar promoción como Activa", se guarda pausada ajustando vigencia al pasado
      if (!shouldBeActive && effectiveStart <= nowObj && effectiveEnd >= nowObj) {
        effectiveEnd = new Date(nowObj.getTime() - 60 * 1000);
        if (effectiveStart > effectiveEnd) {
          effectiveStart = new Date(nowObj.getTime() - 2 * 60 * 1000);
        }
      }

      const payload = {
        name,
        product_id: parseInt(prodId, 10),
        product: {
          id: parseInt(prodId, 10),
          name: prod ? prod.name : 'Producto',
          image: prod ? (prod.images?.[0]?.image || prod.product_image) : null
        },
        discount_type: discType,
        discounted_type: discType,
        discount_value: discVal,
        discounted_value: discVal,
        description: (document.getElementById('promo-description')?.value || '').trim(),
        start_date: effectiveStart.toISOString(),
        end_date: effectiveEnd.toISOString(),
        is_active: shouldBeActive
      };

      if (this.imageFile) {
        payload.imageFile = this.imageFile;
      }

      const saveBtn = document.getElementById('btn-save-promo');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.innerText = 'Guardando...';
      }

      try {
        if (id) {
          await PromotionService.update(id, payload);
          Toast.show('Promoción actualizada con éxito', 'success');
        } else {
          await PromotionService.create(payload);
          Toast.show('Promoción creada con éxito', 'success');
        }
        window.location.hash = '#/promotions';
      } catch (err) {
        console.error('[PromotionFormView] Error al guardar promoción:', err);
        let msg = err?.message || 'Error del servidor';
        if (err?.data && typeof err.data === 'object') {
          const fieldMsgs = Object.entries(err.data)
            .filter(([k]) => !['detail', 'message', 'error'].includes(k))
            .map(([, v]) => (Array.isArray(v) ? v.join(' ') : String(v)))
            .filter(Boolean);
          if (fieldMsgs.length) msg = fieldMsgs.join(' | ');
        }
        Toast.show('Error al guardar promoción: ' + msg, 'error');
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.innerText = id ? 'Actualizar Promoción' : 'Guardar Promoción';
        }
      }
    });

    // Cargar TODOS los productos en segundo plano (recorriendo todas las páginas)
    if (productSelect && !productSelect.value) {
      productSelect.placeholder = 'Cargando catálogo de productos...';
    }
    try {
      const data = await ProductService.listAll();
      this.products = data.results || [];
      if (productSelect) {
        productSelect.placeholder = `Buscar entre ${this.products.length} productos por nombre, marca o SKU...`;
      }
      const options = document.getElementById('promo-product-options');
      if (options) {
        options.innerHTML = this.products.map(p =>
          `<option value="${formatOptionLabel(p).replace(/"/g, '&quot;')}"></option>`
        ).join('');
      }

      if (productSelect && this.currentPromo?.product_id) {
        const selected = this.products.find(p => String(p.id) === String(this.currentPromo.product_id));
        if (selected) {
          this.selectedProduct = selected;
          productSelect.value = formatOptionLabel(selected);
          updateCalculations();
        }
      }
    } catch (err) {
      console.warn('Error al cargar productos para promoción:', err);
    }
  }
};
