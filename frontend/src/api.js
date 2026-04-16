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
