import axios from 'axios';

export const API_BASE_URL = process.env.EXPO_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8100';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 20000,
});

export function withAuth(token) {
  return {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  };
}

export async function downloadWithAuth(path, token) {
  return apiClient.get(path, {
    responseType: 'arraybuffer',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
}
