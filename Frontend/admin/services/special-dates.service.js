import { api } from '../../js/api.js';

export const SpecialDatesService = {
  /**
   * Calcula los días restantes para la próxima ocurrencia de una fecha (mes, día)
   */
  calculateDaysUntil(month, day) {
    const now = new Date();
    const currentYear = now.getFullYear();

    let nextDate = new Date(currentYear, month - 1, day, 0, 0, 0);
    if (nextDate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      nextDate = new Date(currentYear + 1, month - 1, day, 0, 0, 0);
    }

    const diffTime = nextDate.getTime() - new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  },

  /**
   * Obtiene la próxima fecha calendario formateada
   */
  getNextOccurrenceDate(month, day) {
    const now = new Date();
    const currentYear = now.getFullYear();

    let nextDate = new Date(currentYear, month - 1, day, 0, 0, 0);
    if (nextDate < new Date(now.getFullYear(), now.getMonth(), now.getDate())) {
      nextDate = new Date(currentYear + 1, month - 1, day, 0, 0, 0);
    }
    return nextDate;
  },

  /**
   * Lista todas las fechas especiales desde el backend con cálculo dinámico de días restantes
   */
  async list() {
    const response = await api.get('/notifications/dates/');
    const items = response?.results || (Array.isArray(response) ? response : []);

    return items.map(d => {
      const daysUntil = this.calculateDaysUntil(d.month, d.day);
      const daysInAdvance = Number(d.days_in_advance) || 15;
      const isApproaching = d.is_active && daysUntil <= daysInAdvance;
      const nextDate = this.getNextOccurrenceDate(d.month, d.day);

      return {
        ...d,
        days_until: daysUntil,
        days_in_advance: daysInAdvance,
        is_approaching: isApproaching,
        next_occurrence_formatted: nextDate.toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })
      };
    }).sort((a, b) => a.days_until - b.days_until);
  },

  /**
   * Obtiene sólo las fechas que están dentro de su periodo de anticipación (alertas activas)
   */
  async getUpcomingAlerts() {
    const all = await this.list();
    return all.filter(d => d.is_approaching);
  },

  /**
   * Guarda o actualiza una fecha especial en el backend
   */
  async save(data) {
    const payload = {
      name: data.name,
      month: parseInt(data.month, 10),
      day: parseInt(data.day, 10),
      days_in_advance: parseInt(data.days_in_advance || 15, 10),
      description: data.description || '',
      suggested_strategy: data.suggested_strategy || '',
      is_active: data.is_active !== undefined ? Boolean(data.is_active) : true
    };

    if (data.id) {
      return await api.patch(`/notifications/dates/${data.id}/`, payload);
    }
    return await api.post('/notifications/dates/', payload);
  },

  /**
   * Alterna el estado activo de una fecha especial en el backend
   */
  async toggleActive(id, isActive) {
    return await api.patch(`/notifications/dates/${id}/`, { is_active: isActive });
  },

  /**
   * Elimina una fecha comercial especial en el backend
   */
  async delete(id) {
    return await api.delete(`/notifications/dates/${id}/`);
  },

  /**
   * Dispara una evaluación manual de recordatorios en el backend
   */
  async checkNow() {
    return await api.post('/notifications/dates/check-now/', { force: true });
  },

  /**
   * Obtiene alertas activas no leídas desde el backend (/api/notifications/alerts/active/)
   */
  async getActiveAlerts() {
    return await api.get('/notifications/alerts/active/');
  },

  /**
   * Marca una alerta individual como leída en el backend
   */
  async markAlertRead(id) {
    return await api.post(`/notifications/alerts/${id}/mark-read/`, {});
  },

  /**
   * Marca todas las alertas no leídas como leídas en el backend
   */
  async markAllAlertsRead() {
    return await api.post('/notifications/alerts/mark-all-read/', {});
  }
};
