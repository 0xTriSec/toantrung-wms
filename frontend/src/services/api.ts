import axios, { type AxiosError, type InternalAxiosRequestConfig } from 'axios';

const baseURL = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

let accessToken: string | null = null;
let refreshPromise: Promise<string> | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 15_000,
  headers: { 'Content-Type': 'application/json' },
});

const refreshClient = axios.create({ baseURL, withCredentials: true, timeout: 15_000 });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

type RetryableConfig = InternalAxiosRequestConfig & { _retry?: boolean; _retryCount?: number };

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const config = error.config as RetryableConfig | undefined;
    const status = error.response?.status;

    // Host Nginx (limit_req) mặc định trả 503 khi vượt 100r/m + burst 50 nên
    // Dashboard/Danh mục ăn 503 hàng loạt và báo "mất connect server".
    // Chỉ thử lại GET (an toàn, không gây ghi trùng), tối đa 2 lần với backoff.
    const isGet = config?.method?.toLowerCase() === 'get';
    const retryCount = config?._retryCount ?? 0;
    if (config && isGet && (status === 429 || status === 503) && retryCount < 2) {
      config._retryCount = retryCount + 1;
      await new Promise((r) => setTimeout(r, 800 * (retryCount + 1)));
      return api(config);
    }

    const isAuthRequest = config?.url?.includes('/auth/login') || config?.url?.includes('/auth/refresh');

    if (error.response?.status !== 401 || !config || config._retry || isAuthRequest) {
      return Promise.reject(error);
    }

    config._retry = true;
    refreshPromise ??= refreshClient
      .post<{ accessToken: string }>('/auth/refresh')
      .then(({ data }) => {
        setAccessToken(data.accessToken);
        return data.accessToken;
      })
      .finally(() => {
        refreshPromise = null;
      });

    try {
      const token = await refreshPromise;
      config.headers.Authorization = `Bearer ${token}`;
      return api(config);
    } catch (refreshError) {
      setAccessToken(null);
      if (window.location.pathname !== '/login') window.location.assign('/login');
      return Promise.reject(refreshError);
    }
  },
);
