import axios from 'axios';

export const TOKEN_STORAGE_KEY = 'ges_jwt_token';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api',
});

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = handler;
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    const requestUrl = error.config?.url || '';
    const isAuthAttempt =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register');

    if (status === 401 && !isAuthAttempt) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
    }
    return Promise.reject(error);
  }
);

export function getId(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object') {
    if (value._id) return String(value._id);
    if (value.id) return String(value.id);
  }
  return String(value);
}

export function formatINR(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateInput(dateValue) {
  if (!dateValue) return '';
  return String(dateValue).slice(0, 10);
}

export function extractApiError(error, fallback = 'Something went wrong') {
  const data = error?.response?.data;
  if (!data) {
    return { message: error?.message || fallback, details: [] };
  }
  return {
    message: data.error || data.message || fallback,
    details: Array.isArray(data.details) ? data.details : [],
  };
}

export async function extractBlobError(error, fallback = 'Failed to download file') {
  const data = error?.response?.data;
  if (data instanceof Blob) {
    try {
      const text = await data.text();
      const parsed = JSON.parse(text);
      return {
        message: parsed.error || parsed.message || fallback,
        details: Array.isArray(parsed.details) ? parsed.details : [],
      };
    } catch {
      return { message: fallback, details: [] };
    }
  }
  return extractApiError(error, fallback);
}

export default api;
