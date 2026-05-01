import { useState, useEffect, useCallback } from 'react'
import { API, clearAuth, getToken, swStatus, swFriends, swGroups, swSetOwnUser } from './api'
import LoginPage from './components/LoginPage'
import ExpenseForm from './components/ExpenseForm'
import ExpenseTable from './components/ExpenseTable'
import DailySummary from './components/DailySummary'
import MonthlySummary from './components/MonthlySummary'
import SplitwiseSettings from './components/SplitwiseSettings'

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function authHeaders(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function App() {
  const now = new Date()

  // ── Auth state ─────────────────────────────────────────────────────────────
  const [auth, setAuth] = useState(null)        // { token, username }
  const [authChecked, setAuthChecked] = useState(false)

  // ── App state ──────────────────────────────────────────────────────────────
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1)
  const [selectedYear, setSelectedYear] = useState(now.getFullYear())
  const [expenses, setExpenses] = useState([])
  const [dailySummary, setDailySummary] = useState([])
  const [monthlySummary, setMonthlySummary] = useState([])
  const [activeTab, setActiveTab] = useState('expenses')
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [toast, setToast] = useState(null)
  const [darkMode, setDarkMode] = useState(() => {
    const stored = localStorage.getItem('expense_dark_mode')
    return stored ? stored === 'true' : globalThis.matchMedia('(prefers-color-scheme: dark)').matches
  })

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    localStorage.setItem('expense_dark_mode', darkMode)
  }, [darkMode])

  // ── Splitwise state ────────────────────────────────────────────────────────
  const [swConnStatus, setSwConnStatus] = useState(null)   // null | { connected, splitwise_user }
  const [swFriendsList, setSwFriendsList] = useState([])
  const [swGroupsList, setSwGroupsList] = useState([])
  const [showSwSettings, setShowSwSettings] = useState(false)

  // ── Check existing session on mount ───────────────────────────────────────
  useEffect(() => {
    const token = getToken()
    const username = localStorage.getItem('expense_username')
    if (token && username) {
      fetch(`${API}/auth/me`, { headers: authHeaders(token) })
        .then(r => r.ok ? r.json() : Promise.reject())
        .then(u => setAuth({ token, username: u.username }))
        .catch(() => { clearAuth() })
        .finally(() => setAuthChecked(true))
    } else {
      setAuthChecked(true)
    }
  }, [])

  const handleLogin = (token, username) => {
    setAuth({ token, username })
  }

  const handleLogout = async () => {
    if (!auth) return
    try {
      await fetch(`${API}/auth/logout`, {
        method: 'POST',
        headers: authHeaders(auth.token),
      })
    } catch { /* ignore network errors on logout */ }
    clearAuth()
    setAuth(null)
    setExpenses([])
    setDailySummary([])
    setMonthlySummary([])
  }

  // ── Toast ──────────────────────────────────────────────────────────────────
  const showToast = (msg, type = 'success') => {
    setToast({ msg, type })
    setTimeout(() => setToast(null), 2800)
  }

  // ── Data fetching ──────────────────────────────────────────────────────────
  const fetchAll = useCallback(async () => {
    if (!auth) return
    setLoading(true)
    try {
      const hdrs = authHeaders(auth.token)
      const [expRes, dayRes, monRes] = await Promise.all([
        fetch(`${API}/expenses?year=${selectedYear}&month=${selectedMonth}`, { headers: hdrs }),
        fetch(`${API}/expenses/daily-summary?year=${selectedYear}&month=${selectedMonth}`, { headers: hdrs }),
        fetch(`${API}/expenses/monthly-summary`, { headers: hdrs }),
      ])

      // If any call returns 401, session is gone
      if (expRes.status === 401 || dayRes.status === 401 || monRes.status === 401) {
        clearAuth()
        setAuth(null)
        return
      }

      const [expData, dayData, monData] = await Promise.all([
        expRes.json(), dayRes.json(), monRes.json(),
      ])
      setExpenses(expData)
      setDailySummary(dayData)
      setMonthlySummary(monData)
    } catch {
      showToast('Could not reach backend. Is it running?', 'error')
    } finally {
      setLoading(false)
    }
  }, [auth, selectedYear, selectedMonth])

  useEffect(() => { fetchAll() }, [fetchAll])

  // ── Splitwise: load status and data on login ───────────────────────────────
  const fetchSwData = useCallback(async (token) => {
    try {
      const res = await swStatus(token)
      if (!res.ok) return
      const status = await res.json()
      setSwConnStatus(status)
      if (status.connected) {
        const [fRes, gRes] = await Promise.all([swFriends(token), swGroups(token)])
        if (fRes.ok) setSwFriendsList(await fRes.json())
        if (gRes.ok) setSwGroupsList(await gRes.json())
      }
    } catch { /* silently fail */ }
  }, [])

  useEffect(() => {
    if (auth?.token) fetchSwData(auth.token)
  }, [auth, fetchSwData])

  // ── Handle OAuth redirect params (?sw_connected=true or ?sw_error=...) ────
  useEffect(() => {
    if (!auth) return
    const params = new URLSearchParams(window.location.search)
    if (params.has('sw_connected')) {
      showToast('Splitwise connected!', 'success')
      fetchSwData(auth.token)
      setShowSwSettings(true)
      // Clean URL without triggering a reload
      window.history.replaceState({}, '', window.location.pathname)
    } else if (params.has('sw_error')) {
      const reason = params.get('sw_error') || 'unknown'
      const detail = params.get('sw_detail') || ''
      const messages = {
        access_denied: 'Splitwise authorization was denied.',
        invalid_state: 'OAuth state mismatch — please try again.',
        state_expired: 'Authorization timed out — please try again.',
        token_exchange_failed: `Token exchange failed${detail ? ` (HTTP ${detail})` : ''} — check backend terminal for details.`,
        missing_params: 'Incomplete OAuth response from Splitwise.',
        no_access_token: 'Splitwise returned no access token — check backend terminal.',
      }
      showToast(messages[reason] || `Splitwise error: ${reason}${detail ? ` (${detail})` : ''}`, 'error')
      setShowSwSettings(true)
      window.history.replaceState({}, '', window.location.pathname)
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auth])

  const handleSwStatusChange = (newStatus) => {
    setSwConnStatus(newStatus)
    if (newStatus.connected && auth?.token) {
      Promise.all([swFriends(auth.token), swGroups(auth.token)]).then(async ([fRes, gRes]) => {
        if (fRes.ok) setSwFriendsList(await fRes.json())
        if (gRes.ok) setSwGroupsList(await gRes.json())
      })
    } else {
      setSwFriendsList([])
      setSwGroupsList([])
    }
  }

  const handleSwSetOwnUser = async (ownUserId) => {
    if (!auth?.token) return
    const res = await swSetOwnUser(auth.token, ownUserId)
    if (res.ok) {
      setSwConnStatus(prev => prev ? { ...prev, own_user_id: ownUserId } : prev)
    }
  }

  // ── Handlers ───────────────────────────────────────────────────────────────
  const handleAddExpense = async (expense) => {
    try {
      const res = await fetch(`${API}/expenses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders(auth.token) },
        body: JSON.stringify(expense),
      })
      if (res.status === 401) { clearAuth(); setAuth(null); return false }
      if (!res.ok) {
        const err = await res.json()
        showToast(err.detail || 'Failed to add expense', 'error')
        return false
      }
      showToast('Expense added!')
      fetchAll()
      return true
    } catch {
      showToast('Network error', 'error')
      return false
    }
  }

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this expense?')) return
    const res = await fetch(`${API}/expenses/${id}`, {
      method: 'DELETE',
      headers: authHeaders(auth.token),
    })
    if (res.status === 401) { clearAuth(); setAuth(null); return }
    showToast('Expense deleted')
    fetchAll()
  }

  const handleExport = async () => {
    setExporting(true)
    try {
      const res = await fetch(
        `${API}/expenses/export/${selectedYear}/${selectedMonth}`,
        { headers: authHeaders(auth.token) }
      )
      if (res.status === 401) { clearAuth(); setAuth(null); return }
      if (!res.ok) { showToast('Export failed', 'error'); return }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `expenses_${auth.username}_${selectedYear}_${String(selectedMonth).padStart(2, '0')}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
      showToast('Excel downloaded!')
    } catch {
      showToast('Export failed', 'error')
    } finally {
      setExporting(false)
    }
  }

  const years = Array.from({ length: 6 }, (_, i) => now.getFullYear() - 3 + i)

  // ── Render guards ──────────────────────────────────────────────────────────
  if (!authChecked) {
    return (
      <div className="loading" style={{ height: '100vh' }}>
        <div className="spinner" />
        <span>Loading…</span>
      </div>
    )
  }

  if (!auth) {
    return <LoginPage onLogin={handleLogin} />
  }

  // ── Initials avatar ────────────────────────────────────────────────────────
  const initials = auth.username.slice(0, 2).toUpperCase()

  return (
    <div className="app">
      {toast && (
        <div className={`toast toast--${toast.type}`}>{toast.msg}</div>
      )}

      {/* Header */}
      <header className="app-header">
        <div className="header-left">
          <span className="header-logo">💰</span>
          <div>
            <h1>Expense Report</h1>
            <span className="header-sub">Track · Split · Export</span>
          </div>
        </div>
        <div className="header-controls">
          <select
            value={selectedMonth}
            onChange={e => setSelectedMonth(Number(e.target.value))}
          >
            {MONTH_NAMES.map((m, i) => (
              <option key={i + 1} value={i + 1}>{m}</option>
            ))}
          </select>
          <select
            value={selectedYear}
            onChange={e => setSelectedYear(Number(e.target.value))}
          >
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
          <button onClick={handleExport} className="btn-export" disabled={exporting}>
            {exporting ? '⏳ Exporting…' : '📊 Export Excel'}
          </button>

          <button
            className="btn-dark-toggle"
            onClick={() => setDarkMode(d => !d)}
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? '☀️' : '🌙'}
          </button>

          {/* User pill */}
          <div className="user-pill">
            <span className="user-avatar">{initials}</span>
            <span className="user-name">{auth.username}</span>
            <button className="btn-logout" onClick={handleLogout} title="Log out">
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Body */}
      <div className="app-body">
        <aside className="sidebar">
          <h2 className="sidebar-title">Add Expense</h2>
          <ExpenseForm
            onAdd={handleAddExpense}
            selectedYear={selectedYear}
            selectedMonth={selectedMonth}
            swConnected={swConnStatus?.connected ?? false}
            swFriends={swFriendsList}
            swGroups={swGroupsList}
            swSplitwiseUserId={swConnStatus?.own_user_id ?? swConnStatus?.splitwise_user?.id ?? null}
          />

          <div className="sw-sidebar-section">
            <button
              className="btn-sw-toggle"
              onClick={() => setShowSwSettings(s => !s)}
            >
              <span className="sw-logo-badge">SW</span>
              Splitwise {swConnStatus?.connected ? '✓ Connected' : '— Not connected'}
            </button>
            {showSwSettings && (
              <SplitwiseSettings
                token={auth.token}
                swStatus={swConnStatus}
                swFriends={swFriendsList}
                onStatusChange={handleSwStatusChange}
                onSetOwnUser={handleSwSetOwnUser}
              />
            )}
          </div>
        </aside>

        <main className="main-content">
          <nav className="tabs">
            {[
              { key: 'expenses', label: '📋 Expenses' },
              { key: 'daily',    label: '📅 Day-wise' },
              { key: 'monthly',  label: '📆 Month-wise' },
            ].map(t => (
              <button
                key={t.key}
                className={`tab${activeTab === t.key ? ' active' : ''}`}
                onClick={() => setActiveTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {loading ? (
            <div className="loading">
              <div className="spinner" />
              <span>Loading…</span>
            </div>
          ) : (
            <>
              {activeTab === 'expenses' && (
                <ExpenseTable expenses={expenses} onDelete={handleDelete} />
              )}
              {activeTab === 'daily' && (
                <DailySummary data={dailySummary} month={selectedMonth} year={selectedYear} />
              )}
              {activeTab === 'monthly' && (
                <MonthlySummary data={monthlySummary} />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default App
