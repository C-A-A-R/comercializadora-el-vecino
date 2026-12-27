/**
 * config.js - Configuración global para Comercializadora El Vecino
 * Ubicación: Frontend/js/config.js
 * Conexión exclusiva al Backend Django (sin datos estáticos ni mocks).
 */

const CONFIG = {
  storeName: 'EL VECINO',
  APP_NAME: 'EL VECINO',
  APP_TAGLINE: 'Electro & Hogar',
  whatsappNumber: '584247544521',
  WHATSAPP_PHONE: '584247544521',
  DEFAULT_ADVISOR: 'Terminal Bodega Central',
  API_BASE_URL: (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
    ? 'http://localhost:8000/api'
    : 'https://api.comercializadoraelvecino.com/api', // Base API del backend Django
  USE_MOCKS: false,                          // Exclusivamente Backend real Django
  DEBUG: false,
  CURRENCY_LOCALE: 'es-CO',
  CURRENCY_CODE: 'COP',

  // Plantillas de mensajes WhatsApp dinámicos
  whatsappTemplates: {
    generalQuote: "¡Hola El Vecino! Quisiera solicitar una cotización general de los electrodomésticos disponibles en bodega.",
    productQuote: (productName, sku) => `¡Hola Comercializadora El Vecino! Estoy interesado en cotizar el siguiente producto:\n\n📦 *${productName}*\n🔖 *SKU:* ${sku || 'N/A'}\n\n¿Tienen disponibilidad para entrega o despacho?`,
    comboQuote: (comboTitle, sku, includes) => `¡Hola Comercializadora El Vecino! Me interesa la siguiente promoción especial:\n\n🔥 *${comboTitle}*\n🔖 *SKU:* ${sku || 'N/A'}\n📋 *Incluye:* ${includes || 'Equipos seleccionados'}\n\n¿Está disponible actualmente?`
  },

  // Beneficios de bodega
  benefits: [
    { icon: "local_shipping", title: "Flete Bonificado", subtitle: "En combos seleccionados" },
    { icon: "verified_user", title: "Crédito Inmediato", subtitle: "Planes flexibles a tu medida sin papeleo" },
    { icon: "bolt", title: "Respuesta < 5 min", subtitle: "Asesoría técnica directa" },
    { icon: "warehouse", title: "Directo de Bodega", subtitle: "Sin intermediarios" }
  ],

  STORAGE_KEYS: {
    JWT_TOKEN: 'el_vecino_jwt_token',
    USER_DATA: 'el_vecino_user',
    CART: 'el_vecino_cart',
    FAVORITES: 'el_vecino_favorites',
    PRODUCTS_CACHE: 'el_vecino_products_cache',
    CATEGORIES_CACHE: 'el_vecino_categories_cache'
  },

  ROLES: {
    ADMIN: 'admin',
    CLIENT: 'cliente'
  },

  formatCurrency(value) {
    if (typeof value !== 'number') value = Number(value) || 0;
    return new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0
    }).format(value);
  }
};

// Auxiliares de formateo numérico y de moneda
const formatUSD = (amount) => {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount || 0);
};

const formatCOP = (amount) => {
  return new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(amount || 0);
};

// Vinculación global para scripts estándar del navegador
if (typeof window !== 'undefined') {
  window.CONFIG = CONFIG;
  window.formatUSD = formatUSD;
  window.formatCOP = formatCOP;
}

if (typeof globalThis !== 'undefined') {
  globalThis.CONFIG = CONFIG;
  globalThis.formatUSD = formatUSD;
  globalThis.formatCOP = formatCOP;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CONFIG, formatUSD, formatCOP };
}
