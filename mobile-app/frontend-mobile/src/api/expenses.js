import { apiClient, downloadWithAuth, withAuth } from './client';

export async function fetchExpenses(token, year, month) {
  const response = await apiClient.get(`/expenses?year=${year}&month=${month}`, withAuth(token));
  return response.data;
}

export async function fetchDailySummary(token, year, month) {
  const response = await apiClient.get(`/expenses/daily-summary?year=${year}&month=${month}`, withAuth(token));
  return response.data;
}

export async function fetchMonthlySummary(token) {
  const response = await apiClient.get('/expenses/monthly-summary', withAuth(token));
  return response.data;
}

export async function createExpense(token, payload) {
  const response = await apiClient.post('/expenses', payload, withAuth(token));
  return response.data;
}

export async function deleteExpense(token, expenseId) {
  const response = await apiClient.delete(`/expenses/${expenseId}`, withAuth(token));
  return response.data;
}

export async function downloadMonthlyExcel(token, year, month) {
  return downloadWithAuth(`/expenses/export/${year}/${month}`, token);
}
