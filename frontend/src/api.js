import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  timeout: 15000,
  headers: { Accept: 'application/json' }
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.code === 'ECONNABORTED') {
      error.message = 'The request timed out. Please try again.';
    } else if (!error.response) {
      error.message = 'Cannot connect to the backend. Check that the API server is running.';
    }
    return Promise.reject(error);
  }
);

/**
 * Returns the API's data payload. For paginated endpoints, preserves the
 * pagination object because the table pages depend on its total count.
 */
export async function getData(path, params = {}) {
  const response = await api.get(path, { params });
  const payload = response.data;

  if (!payload?.success) {
    throw new Error(payload?.error || 'The API request was unsuccessful.');
  }

  if (payload.pagination) {
    return {
      data: payload.data ?? [],
      pagination: payload.pagination
    };
  }

  return payload.data;
}
