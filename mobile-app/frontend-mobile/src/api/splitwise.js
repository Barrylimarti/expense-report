import { apiClient, withAuth } from './client';

export async function splitwiseOAuthConfig() {
  const response = await apiClient.get('/splitwise/oauth/config');
  return response.data;
}

export async function splitwiseAuthorizeUrl(token) {
  const response = await apiClient.post('/splitwise/oauth/authorize-url', {}, withAuth(token));
  return response.data;
}

export async function splitwiseStatus(token) {
  const response = await apiClient.get('/splitwise/status', withAuth(token));
  return response.data;
}

export async function splitwiseDisconnect(token) {
  const response = await apiClient.delete('/splitwise/connect', withAuth(token));
  return response.data;
}

export async function splitwiseFriends(token) {
  const response = await apiClient.get('/splitwise/friends', withAuth(token));
  return response.data;
}

export async function splitwiseGroups(token) {
  const response = await apiClient.get('/splitwise/groups', withAuth(token));
  return response.data;
}

export async function splitwiseSetOwnUser(token, ownUserId) {
  const response = await apiClient.post('/splitwise/set-own-user', { own_user_id: ownUserId }, withAuth(token));
  return response.data;
}
