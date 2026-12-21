import { api } from '../../js/api.js';

export const ConfigService = {
  /**
   * Obtiene la tasa de cambio actual desde el backend.
   * @returns {Promise<{tasa_usd_cop: number, fecha_actualizacion: string}>}
   */
  async getTasaCambio() {
    const summary = await api.get('/dashboard/summary/');
    return {
      tasa_usd_cop: Number(summary?.tasa_cambio) || 4200,
      fecha_actualizacion: new Date().toISOString()
    };
  },

  /**
   * Actualiza la tasa de cambio USD/COP en el backend.
   * @param {number} nuevaTasa
   */
  async updateTasaCambio(nuevaTasa) {
    return await api.patch('/config/tasa-cambio/', { tasa_usd_cop: nuevaTasa });
  }
};
