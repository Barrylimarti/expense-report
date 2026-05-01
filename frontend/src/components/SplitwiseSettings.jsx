import { useState, useEffect } from 'react'
import { swGetOAuthUrl, swDisconnect, swOAuthConfig } from '../api'

export default function SplitwiseSettings({ token, swStatus, swFriends = [], onStatusChange, onSetOwnUser }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [oauthEnabled, setOauthEnabled] = useState(null) // null = loading, true/false
  const [identityLoading, setIdentityLoading] = useState(false)

  useEffect(() => {
    swOAuthConfig()
      .then(r => r.json())
      .then(d => setOauthEnabled(d.oauth_enabled))
      .catch(() => setOauthEnabled(false))
  }, [])

  const handleLoginWithSplitwise = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await swGetOAuthUrl(token)
      const data = await res.json()
      if (!res.ok) {
        setError(data.detail || 'Could not start Splitwise login')
        return
      }
      // Full-page redirect to Splitwise authorization page
      window.location.href = data.url
    } catch {
      setError('Network error — is the backend running?')
    } finally {
      setLoading(false)
    }
  }

  const handleDisconnect = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await swDisconnect(token)
      if (!res.ok) {
        const data = await res.json()
        setError(data.detail || 'Disconnect failed')
        return
      }
      onStatusChange({ connected: false })
    } catch {
      setError('Network error')
    } finally {
      setLoading(false)
    }
  }

  const handleIdentityChange = async (e) => {
    const val = e.target.value
    const ownUserId = val === '' ? null : parseInt(val)
    setIdentityLoading(true)
    try {
      await onSetOwnUser(ownUserId)
    } finally {
      setIdentityLoading(false)
    }
  }

  if (swStatus?.connected) {
    const u = swStatus.splitwise_user
    const currentOwnId = swStatus.own_user_id ?? u?.id ?? null

    // Build identity options: the connected account + all friends
    const allUsers = [
      u ? { id: u.id, first_name: u.first_name, last_name: u.last_name } : null,
      ...swFriends.filter(f => f.id !== u?.id),
    ].filter(Boolean)

    const currentUser = allUsers.find(p => p.id === currentOwnId)
    const isDefaultIdentity = currentOwnId === u?.id

    return (
      <div className="sw-settings sw-settings--connected">
        <div className="sw-badge">
          <span className="sw-dot sw-dot--green" />
          <span>
            Connected as <strong>{u?.first_name} {u?.last_name}</strong>
            {u?.email && <span className="sw-email"> ({u.email})</span>}
          </span>
        </div>

        {/* Identity picker */}
        <div className="sw-identity-section">
          <label className="sw-identity-label">
            You pay as:
          </label>
          {allUsers.length > 1 ? (
            <select
              className="sw-identity-select"
              value={currentOwnId ?? ''}
              onChange={handleIdentityChange}
              disabled={identityLoading}
            >
              {allUsers.map(p => (
                <option key={p.id} value={p.id}>
                  {p.first_name} {p.last_name}{p.id === u?.id ? ' (connected account)' : ''}
                </option>
              ))}
            </select>
          ) : (
            <span className="sw-identity-name">
              {currentUser ? `${currentUser.first_name} ${currentUser.last_name}` : 'Not set'}
            </span>
          )}
          {!isDefaultIdentity && currentUser && (
            <span className="sw-identity-note">
              ✓ Expenses will be recorded as paid by <strong>{currentUser.first_name} {currentUser.last_name}</strong>
            </span>
          )}
          {allUsers.length <= 1 && (
            <p className="sw-hint" style={{ marginTop: '4px', fontSize: '0.78rem' }}>
              Add yourself as a friend in Splitwise to change this.
            </p>
          )}
        </div>

        <button
          className="btn-sw-disconnect"
          onClick={handleDisconnect}
          disabled={loading}
        >
          {loading ? 'Disconnecting…' : 'Disconnect Splitwise'}
        </button>
        {error && <p className="sw-error">{error}</p>}
      </div>
    )
  }

  return (
    <div className="sw-settings">
      {oauthEnabled === null ? (
        <p className="sw-hint">Checking configuration…</p>
      ) : oauthEnabled ? (
        <>
          <p className="sw-hint">
            Connect your Splitwise account to split expenses with friends and groups directly from this app.
          </p>
          <button
            className="btn-sw-oauth"
            onClick={handleLoginWithSplitwise}
            disabled={loading}
          >
            {loading ? 'Redirecting…' : (
              <>
                <span className="sw-logo-badge">SW</span>
                Login with Splitwise
              </>
            )}
          </button>
        </>
      ) : (
        <p className="sw-hint sw-hint--warn">
          Splitwise OAuth is not configured on this server.
          Set <code>SPLITWISE_CLIENT_ID</code> and <code>SPLITWISE_CLIENT_SECRET</code> in the backend environment.
        </p>
      )}
      {error && <p className="sw-error">{error}</p>}
    </div>
  )
}
