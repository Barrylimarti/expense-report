import * as SecureStore from 'expo-secure-store';

import { apiClient, withAuth } from './client';

const TOKEN_KEY = 'expense_token';
const USERNAME_KEY = 'expense_username';

export async function login(username, password) {
  const response = await apiClient.post('/auth/login', { username, password });
  return response.data;
}

export async function register(username, password) {
  const response = await apiClient.post('/auth/register', { username, password });
  return response.data;
}

export async function getCurrentUser(token) {
  const response = await apiClient.get('/auth/me', withAuth(token));
  return response.data;
}

export async function logout(token) {
  await apiClient.post('/auth/logout', {}, withAuth(token));
}

export async function saveAuth(token, username) {
  await SecureStore.setItemAsync(TOKEN_KEY, token);
  await SecureStore.setItemAsync(USERNAME_KEY, username);
}

export async function loadAuth() {
  const [token, username] = await Promise.all([
    SecureStore.getItemAsync(TOKEN_KEY),
    SecureStore.getItemAsync(USERNAME_KEY),
  ]);

  if (!token || !username) return null;
  return { token, username };
}

export async function clearAuth() {
  await Promise.all([
    SecureStore.deleteItemAsync(TOKEN_KEY),
    SecureStore.deleteItemAsync(USERNAME_KEY),
  ]);
}
