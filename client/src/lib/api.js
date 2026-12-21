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
    const url = error.config?.url || '';
    const isAuthAttempt = url.includes('/auth/login') || url.includes('/auth/register');

    if (status === 401 && !isAuthAttempt) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      if (unauthorizedHandler) unauthorizedHandler();
    }
    return Promise.reject(error);
  }
);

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
      const parsed = JSON.parse(await data.text());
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
