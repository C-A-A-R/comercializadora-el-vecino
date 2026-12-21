import { api } from '../../js/api.js';

export const DashboardService = {
  async getSummary() {
    const data = await api.get('/dashboard/summary/');
    return { data, isOffline: false };
  }
};
