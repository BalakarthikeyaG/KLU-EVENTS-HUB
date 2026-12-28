import axios from 'axios';

const rawApiBase = (import.meta.env.VITE_API_BASE_URL || '/api/v1').replace(/\/+$/, '');
export const API_BASE_URL = rawApiBase;
export const BACKEND_ORIGIN = rawApiBase.startsWith('http')
  ? rawApiBase.replace(/\/api\/v1$/, '')
  : '';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('klu_access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function extractErrorMessage(err, fallback = 'Something went wrong. Please try again.') {
  const detail = err?.response?.data?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail) && detail.length > 0) {
    return detail.map((d) => d?.msg || String(d)).join(', ');
  }
  return err?.message || fallback;
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:')) {
    return url;
  }
  return BACKEND_ORIGIN ? `${BACKEND_ORIGIN}${url.startsWith('/') ? '' : '/'}${url}` : url;
}

export function formatEventDate(dateStr) {
  if (!dateStr) return '';
  try {
    const dt = new Date(`${dateStr}T00:00:00`);
    return dt.toLocaleDateString('en-IN', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

export function formatTime12(timeStr) {
  if (!timeStr) return '';
  const [hStr, mStr] = timeStr.slice(0, 5).split(':');
  const h = Number(hStr);
  const m = mStr || '00';
  if (Number.isNaN(h)) return timeStr;
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12}:${m} ${suffix}`;
}

export default api;

