import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

// Create Axios instance
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

// ─── Request Interceptor ─────────────────────────────────────────────────────
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('sq_access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ─── Response Interceptor ────────────────────────────────────────────────────
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const requestUrl = originalRequest?.url || '';
    const isAuthRequest = /\/auth\/(login|refresh|logout)$/.test(requestUrl);

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthRequest) {
      originalRequest._retry = true;

      try {
        const refreshToken = localStorage.getItem('sq_refresh_token');
        if (!refreshToken) {
          throw new Error('No refresh token');
        }

        const response = await axios.post(`${API_BASE_URL}/auth/refresh`, {
          refreshToken,
        });

        const { accessToken, refreshToken: rotatedRefreshToken } = response.data.data;
        localStorage.setItem('sq_access_token', accessToken);
        if (rotatedRefreshToken) localStorage.setItem('sq_refresh_token', rotatedRefreshToken);

        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      } catch {
        // Refresh failed — clear tokens and redirect to login
        localStorage.removeItem('sq_access_token');
        localStorage.removeItem('sq_refresh_token');
        localStorage.removeItem('sq_user');
        window.dispatchEvent(new CustomEvent('auth:logout'));
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

export default api;

// ─── API Service Functions ───────────────────────────────────────────────────

// Auth
export const authAPI = {
  login: (credentials) => api.post('/auth/login', credentials),
  logout: () => api.post('/auth/logout'),
  getMe: () => api.get('/auth/me'),
  refresh: (refreshToken) => api.post('/auth/refresh', { refreshToken }),
};

// Users
export const usersAPI = {
  list: (params) => api.get('/users', { params }),
  create: (data) => api.post('/users', data),
  update: (id, data) => api.put(`/users/${id}`, data),
  delete: (id) => api.delete(`/users/${id}`),
  resetPassword: (id, data) => api.post(`/users/${id}/reset-password`, data),
};

// Patients
export const patientsAPI = {
  list: (params) => api.get('/patients', { params }),
  create: (data) => api.post('/patients', data),
  get: (id) => api.get(`/patients/${id}`),
  search: (query) => api.get('/patients/search', { params: { q: query } }),
};

// Departments
export const departmentsAPI = {
  list: (params) => api.get('/departments', { params }),
  create: (data) => api.post('/departments', data),
  update: (id, data) => api.put(`/departments/${id}`, data),
  delete: (id) => api.delete(`/departments/${id}`),
};

// Doctors
export const doctorsAPI = {
  list: (params) => api.get('/doctors', { params }),
  get: (id) => api.get(`/doctors/${id}`),
  create: (data) => api.post('/doctors', data),
  update: (id, data) => api.put(`/doctors/${id}`, data),
  delete: (id) => api.delete(`/doctors/${id}`),
  getQueue: (id) => api.get(`/doctors/${id}/queue`),
  setAvailability: (id, data) => api.post(`/doctors/${id}/availability`, data),
  setSchedule: (id, data) => api.post(`/doctors/${id}/schedule`, data),
  getWorkload: (params) => api.get('/doctors/workload', { params }),
};

export const trackingAPI = {
  setLanguage: (qrSecret, locale) => api.put(`/track/${qrSecret}/language`, { locale }),
  updatePreferences: (qrSecret, data) => api.put(`/track/${qrSecret}/preferences`, data),
  subscribeDevice: (qrSecret, data) => api.post(`/track/${qrSecret}/devices`, data),
  getVapidKey: (qrSecret) => api.get(`/track/${qrSecret}/vapid-key`),
};

// Queue
export const queueAPI = {
  createToken: (data) => api.post('/queue/token', data),
  getTokenByQR: (qrSecret) => api.get(`/queue/token/${qrSecret}`),
  lookupToken: (tokenNumber, doctorId) =>
    api.get(`/queue/token/lookup/${tokenNumber}`, { params: { doctor_id: doctorId } }),
  callNext: (data) => api.post('/queue/call-next', data),
  startConsultation: (data) => api.post('/queue/start', data),
  completeConsultation: (data) => api.post('/queue/complete', data),
  skipToken: (data) => api.post('/queue/skip', data),
  recallToken: (tokenId) => api.post(`/queue/recall/${tokenId}`),
  pauseQueue: (data) => api.post('/queue/pause', data),
  resumeQueue: (data) => api.post('/queue/resume', data),
  assignPriority: (data) => api.post('/queue/priority', data),
  getDisplay: (doctorId) => api.get(`/queue/display/${doctorId}`),
  cancelToken: (tokenId) => api.post(`/queue/cancel/${tokenId}`),
  checkIn: (qrSecret) => api.post(`/queue/check-in/${qrSecret}`),
  updatePresence: (data) => api.post('/queue/presence', data),
  reassign: (data) => api.post('/doctors/reassign', data),
};

// Notifications
export const notificationsAPI = {
  getForToken: (tokenId) => api.get('/notifications', { params: { token_id: tokenId } }),
  markRead: (id) => api.put(`/notifications/${id}/read`),
  markAllRead: (tokenId) => api.put('/notifications/mark-all-read', null, { params: { token_id: tokenId } }),
  subscribe: (data) => api.post('/notifications/subscribe', data),
  getVapidKey: () => api.get('/notifications/vapid-key'),
};

// Analytics
export const analyticsAPI = {
  getSummary: (params) => api.get('/analytics/summary', { params }),
  getDoctorStats: (params) => api.get('/analytics/doctors', { params }),
  getWeekly: () => api.get('/analytics/weekly'),
  getPeakHours: () => api.get('/analytics/peak-hours'),
};

// Settings
export const settingsAPI = {
  get: (doctorId) => api.get(`/settings/${doctorId}`),
  update: (doctorId, data) => api.put(`/settings/${doctorId}`, data),
};
