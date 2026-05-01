export const API = 'http://localhost:8000'

export function getToken() {
  return localStorage.getItem('expense_token')
}

export function saveAuth(token, username) {
  localStorage.setItem('expense_token', token)
  localStorage.setItem('expense_username', username)
}

export function clearAuth() {
  localStorage.removeItem('expense_token')
  localStorage.removeItem('expense_username')
}

export async function apiFetch(path, options = {}, token) {
  const t = token ?? getToken()
  const isFormData = options.body instanceof FormData
  const headers = {
    ...(!isFormData && options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(t ? { Authorization: `Bearer ${t}` } : {}),
    ...options.headers,
  }
  return fetch(`${API}${path}`, { ...options, headers })
}

// ── Splitwise helpers ──────────────────────────────────────────────────────

export async function swOAuthConfig() {
  return fetch(`${API}/splitwise/oauth/config`)
}

export async function swGetOAuthUrl(token) {
  return apiFetch('/splitwise/oauth/authorize-url', { method: 'POST' }, token)
}

export async function swStatus(token) {
  return apiFetch('/splitwise/status', {}, token)
}

export async function swDisconnect(token) {
  return apiFetch('/splitwise/connect', { method: 'DELETE' }, token)
}

export async function swFriends(token) {
  return apiFetch('/splitwise/friends', {}, token)
}

export async function swGroups(token) {
  return apiFetch('/splitwise/groups', {}, token)
}

export async function swSetOwnUser(token, ownUserId) {
  return apiFetch('/splitwise/set-own-user', {
    method: 'POST',
    body: JSON.stringify({ own_user_id: ownUserId }),
  }, token)
}
