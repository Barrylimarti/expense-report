import { useState, useEffect, useRef } from 'react'

const EXPENSE_TYPES = ['Grocery', 'Travel', 'Food', 'Dineout', 'Shopping', 'Extra', 'Investment', 'Bills', 'Trip', 'Rent']
const MAX_RECENT_GROUPS = 3
const MAX_RECENT_FRIENDS = 5

function getDefaultDate(year, month) {
  const today = new Date()
  if (today.getFullYear() === year && today.getMonth() + 1 === month) {
    return `${year}-${String(month).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  }
  return `${year}-${String(month).padStart(2, '0')}-01`
}

function loadRecent(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] }
}

export default function ExpenseForm({
  onAdd, selectedYear, selectedMonth,
  swConnected, swFriends, swGroups, swSplitwiseUserId,
}) {
  const [form, setForm] = useState({
    date: getDefaultDate(selectedYear, selectedMonth),
    amount: '',
    type: 'Grocery',
    split_title: '',
    description: '',
  })
  const [submitting, setSubmitting] = useState(false)

  // Splitwise state
  const [swSync, setSwSync] = useState(false)
  const [swMode, setSwMode] = useState('group')
  const [swGroupId, setSwGroupId] = useState('')
  const [swGroupMembers, setSwGroupMembers] = useState([])
  const [swSelectedMembers, setSwSelectedMembers] = useState([])
  const [swSelectedFriends, setSwSelectedFriends] = useState([])
  const [swMyPaid, setSwMyPaid] = useState('')
  const [swFriendsOpen, setSwFriendsOpen] = useState(false)
  const friendsDropdownRef = useRef(null)
  const [swSplitType, setSwSplitType] = useState('equal') // 'equal' | 'unequal'
  const [swUnequalShares, setSwUnequalShares] = useState({}) // { me: '50.00', [userId]: '25.00' }

  // Recent selections persisted in localStorage
  const [recentGroups, setRecentGroups] = useState(() => loadRecent('sw_recent_groups'))
  const [recentFriends, setRecentFriends] = useState(() => loadRecent('sw_recent_friends'))

  // Update date when month/year changes
  useEffect(() => {
    setForm(prev => ({ ...prev, date: getDefaultDate(selectedYear, selectedMonth) }))
  }, [selectedYear, selectedMonth])

  // Turn off sync if Splitwise gets disconnected
  useEffect(() => {
    if (!swConnected) setSwSync(false)
  }, [swConnected])

  // When group selection changes, populate member list (exclude current SW user)
  useEffect(() => {
    if (!swGroupId) { setSwGroupMembers([]); setSwSelectedMembers([]); return }
    const group = swGroups.find(g => g.id === parseInt(swGroupId))
    if (!group) { setSwGroupMembers([]); setSwSelectedMembers([]); return }
    const others = (group.members || []).filter(m => m.id !== swSplitwiseUserId)
    setSwGroupMembers(others)
    setSwSelectedMembers(others.map(m => m.id))
  }, [swGroupId, swGroups, swSplitwiseUserId])

  // Close friends dropdown on outside click
  useEffect(() => {
    function onOutside(e) {
      if (friendsDropdownRef.current && !friendsDropdownRef.current.contains(e.target)) {
        setSwFriendsOpen(false)
      }
    }
    if (swFriendsOpen) document.addEventListener('mousedown', onOutside)
    return () => document.removeEventListener('mousedown', onOutside)
  }, [swFriendsOpen])

  // Keep unequal shares map in sync when participants change
  useEffect(() => {
    if (swSplitType !== 'unequal') return
    setSwUnequalShares(prev => {
      const keys = new Set([
        'me',
        ...(swMode === 'group'
          ? swSelectedMembers.map(String)
          : swSelectedFriends.map(f => String(f.id))),
      ])
      const next = {}
      keys.forEach(k => { next[k] = Object.prototype.hasOwnProperty.call(prev, k) ? prev[k] : '0.00' })
      return next
    })
  }, [swSelectedMembers, swSelectedFriends, swMode, swSplitType])

  const handleSplitTypeChange = (type) => {
    setSwSplitType(type)
    if (type === 'unequal' && amount > 0) {
      const n = swMode === 'group'
        ? swSelectedMembers.length + 1
        : swSelectedFriends.length + 1
      const baseShare = Math.floor(amount * 100 / n) / 100
      const myShare = Math.round((amount - baseShare * (n - 1)) * 100) / 100
      const shares = { me: myShare.toFixed(2) }
      if (swMode === 'group') {
        swSelectedMembers.forEach(id => { shares[String(id)] = baseShare.toFixed(2) })
      } else {
        swSelectedFriends.forEach(f => { shares[String(f.id)] = baseShare.toFixed(2) })
      }
      setSwUnequalShares(shares)
    }
  }

  const handleChange = (e) => {
    const { name, value } = e.target
    setForm(prev => ({ ...prev, [name]: value }))
  }

  const toggleFriend = (friend) => {
    setSwSelectedFriends(prev => {
      const exists = prev.find(f => f.id === friend.id)
      return exists ? prev.filter(f => f.id !== friend.id) : [...prev, friend]
    })
  }

  const toggleMember = (id) => {
    setSwSelectedMembers(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id])
  }

  const isInvestment = form.type === 'Investment'
  const amount = parseFloat(form.amount) || 0

  // Derive split count from SW selections; no manual field needed
  const groupSplitCount = swSelectedMembers.length + 1
  const friendCount = swSelectedFriends.length
  const friendTotalPeople = friendCount + 1
  const splitCount = isInvestment ? 1
    : (swSync ? (swMode === 'group' ? groupSplitCount : friendTotalPeople) : 1)

  const groupEqualShare = amount > 0 && groupSplitCount > 1 ? amount / groupSplitCount : 0
  const friendEqualShare = amount > 0 && friendTotalPeople > 1 ? amount / friendTotalPeople : 0
  const myPaidAmt = parseFloat(swMyPaid) || amount

  // Unequal split validation
  const unequalTotal = swSplitType === 'unequal'
    ? Object.values(swUnequalShares).reduce((s, v) => s + (parseFloat(v) || 0), 0)
    : 0
  const unequalRemaining = amount - unequalTotal
  const unequalValid = Math.abs(unequalRemaining) < 0.01

  // Date range constraints
  const lastDay = new Date(selectedYear, selectedMonth, 0).getDate()
  const minDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`
  const maxDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

  const saveRecentGroup = (groupId) => {
    const group = swGroups.find(g => g.id === parseInt(groupId))
    if (!group) return
    const updated = [
      { id: group.id, name: group.name },
      ...recentGroups.filter(g => g.id !== group.id),
    ].slice(0, MAX_RECENT_GROUPS)
    setRecentGroups(updated)
    localStorage.setItem('sw_recent_groups', JSON.stringify(updated))
  }

  const saveRecentFriends = (friends) => {
    const updated = [
      ...friends,
      ...recentFriends.filter(r => !friends.find(f => f.id === r.id)),
    ].slice(0, MAX_RECENT_FRIENDS)
    setRecentFriends(updated)
    localStorage.setItem('sw_recent_friends', JSON.stringify(updated))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!amount || amount <= 0) return

    let swPayload = {}
    if (swSync && swConnected) {
      if (swMode === 'group') {
        if (!swGroupId) { alert('Please select a Splitwise group.'); return }
        if (swSelectedMembers.length === 0) { alert('Please select at least one group member to split with.'); return }

        const selectedObjs = swGroupMembers.filter(m => swSelectedMembers.includes(m.id))
        let shares
        if (swSplitType === 'unequal') {
          if (!unequalValid) {
            alert(`Unequal split amounts total ₹${unequalTotal.toFixed(2)} but must equal ₹${amount.toFixed(2)}.`)
            return
          }
          shares = [
            { user_id: swSplitwiseUserId || null, paid_share: amount.toFixed(2), owed_share: (parseFloat(swUnequalShares['me']) || 0).toFixed(2) },
            ...selectedObjs.map(m => ({ user_id: m.id, paid_share: '0.00', owed_share: (parseFloat(swUnequalShares[String(m.id)]) || 0).toFixed(2) })),
          ]
        } else {
          const total = selectedObjs.length + 1
          const baseShare = Math.floor(amount * 100 / total) / 100
          const myEqualShare = Math.round((amount - baseShare * (total - 1)) * 100) / 100
          shares = [
            { user_id: swSplitwiseUserId || null, paid_share: amount.toFixed(2), owed_share: myEqualShare.toFixed(2) },
            ...selectedObjs.map(m => ({ user_id: m.id, paid_share: '0.00', owed_share: baseShare.toFixed(2) })),
          ]
        }
        swPayload = { splitwise_sync: true, splitwise_group_id: parseInt(swGroupId), splitwise_shares: shares }
      } else {
        if (swSelectedFriends.length === 0) { alert('Please select at least one friend to split with.'); return }
        const paidAmt = parseFloat(swMyPaid) || amount
        if (paidAmt > amount + 0.01) { alert('Amount I paid cannot exceed total expense.'); return }

        let shares
        if (swSplitType === 'unequal') {
          if (!unequalValid) {
            alert(`Unequal split amounts total ₹${unequalTotal.toFixed(2)} but must equal ₹${amount.toFixed(2)}.`)
            return
          }
          const myPaidShare = paidAmt.toFixed(2)
          const othersTotal = amount - paidAmt
          shares = [
            { user_id: swSplitwiseUserId || null, paid_share: myPaidShare, owed_share: (parseFloat(swUnequalShares['me']) || 0).toFixed(2) },
            ...swSelectedFriends.map(f => ({
              user_id: f.id,
              paid_share: (friendCount > 0 ? othersTotal / friendCount : 0).toFixed(2),
              owed_share: (parseFloat(swUnequalShares[String(f.id)]) || 0).toFixed(2),
            })),
          ]
        } else {
          const baseFriendShare = Math.floor(amount * 100 / friendTotalPeople) / 100
          const myEqualFriendShare = Math.round((amount - baseFriendShare * (friendTotalPeople - 1)) * 100) / 100
          const myPaidShare = paidAmt.toFixed(2)
          const othersTotal = amount - parseFloat(myPaidShare)
          shares = [
            { user_id: swSplitwiseUserId || null, paid_share: myPaidShare, owed_share: myEqualFriendShare.toFixed(2) },
            ...swSelectedFriends.map(f => ({
              user_id: f.id,
              paid_share: (friendCount > 0 ? othersTotal / friendCount : 0).toFixed(2),
              owed_share: baseFriendShare.toFixed(2),
            })),
          ]
        }
        swPayload = { splitwise_sync: true, splitwise_group_id: 0, splitwise_shares: shares }
      }
    }

    const personalShare = (swSync && swSplitType === 'unequal')
      ? parseFloat(swUnequalShares['me']) || 0
      : null

    setSubmitting(true)
    const ok = await onAdd({
      date: form.date,
      amount,
      type: form.type,
      split_count: splitCount,
      ...(personalShare !== null ? { personal_share: personalShare } : {}),
      split_title: form.split_title.trim() || null,
      description: form.description.trim() || null,
      ...swPayload,
    })
    if (ok) {
      if (swSync && swMode === 'group' && swGroupId) saveRecentGroup(swGroupId)
      if (swSync && swMode === 'friends' && swSelectedFriends.length > 0) saveRecentFriends(swSelectedFriends)
      setForm(prev => ({ ...prev, amount: '', split_title: '', description: '' }))
      setSwSync(false)
      setSwGroupId('')
      setSwGroupMembers([])
      setSwSelectedMembers([])
      setSwSelectedFriends([])
      setSwMyPaid('')
      setSwSplitType('equal')
      setSwUnequalShares({})
    }
    setSubmitting(false)
  }

  return (
    <form className="expense-form" onSubmit={handleSubmit} autoComplete="off">
      <div className="form-group">
        <label>Date</label>
        <input type="date" name="date" value={form.date} min={minDate} max={maxDate} onChange={handleChange} required />
      </div>

      <div className="form-group">
        <label>Expense Type</label>
        <input
          list="expense-types-datalist"
          name="type"
          value={form.type}
          onChange={handleChange}
          placeholder="Select or type a category"
          maxLength={50}
          autoComplete="off"
          required
        />
        <datalist id="expense-types-datalist">
          {EXPENSE_TYPES.map(t => <option key={t} value={t} />)}
        </datalist>
      </div>

      <div className="form-group">
        <label>Amount (₹)</label>
        <input type="number" name="amount" value={form.amount} onChange={handleChange} placeholder="0.00" min="0.01" step="0.01" required />
      </div>

      {isInvestment && (
        <div className="investment-note">📈 Investment is always your own — no split applied.</div>
      )}

      {amount > 0 && isInvestment && (
        <div className="split-preview">
          <div className="split-row"><span>📈 Full investment</span><span>₹{amount.toFixed(2)}</span></div>
        </div>
      )}

      <div className="form-group">
        <label>Description (optional)</label>
        <input type="text" name="description" value={form.description} onChange={handleChange} placeholder="e.g. Weekly groceries" maxLength={120} />
      </div>

      {/* ── Splitwise section ── */}
      {swConnected && !isInvestment && (
        <div className="sw-expense-section">
          <label className="sw-toggle-label">
            <input type="checkbox" checked={swSync} onChange={e => setSwSync(e.target.checked)} />
            <span className="sw-logo-badge">SW</span>
            Also split on Splitwise
          </label>

          {swSync && (
            <div className="sw-split-options">

              {/* Split title — only shown when splitting */}
              <div className="form-group sw-split-title-group">
                <label>Split Title (optional)</label>
                <input
                  type="text"
                  name="split_title"
                  value={form.split_title}
                  onChange={handleChange}
                  placeholder="e.g. Dinner with friends"
                  maxLength={80}
                />
              </div>

              <div className="sw-mode-tabs">
                <button type="button" className={`sw-mode-tab ${swMode === 'group' ? 'active' : ''}`} onClick={() => setSwMode('group')}>
                  Split in Group
                </button>
                <button type="button" className={`sw-mode-tab ${swMode === 'friends' ? 'active' : ''}`} onClick={() => setSwMode('friends')}>
                  Split with Friends
                </button>
              </div>

              {/* ── Group mode ── */}
              {swMode === 'group' && (
                <>
                  {/* Recent groups quick-select */}
                  {recentGroups.filter(rg => swGroups.find(g => g.id === rg.id)).length > 0 && (
                    <div className="sw-recent-row">
                      <span className="sw-recent-label">Recent</span>
                      {recentGroups.map(rg => {
                        if (!swGroups.find(g => g.id === rg.id)) return null
                        return (
                          <button
                            key={rg.id}
                            type="button"
                            className={`sw-recent-chip ${swGroupId === String(rg.id) ? 'active' : ''}`}
                            onClick={() => setSwGroupId(String(rg.id))}
                          >
                            {rg.name}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  <div className="form-group">
                    <label>Select Group</label>
                    {swGroups.length === 0 ? (
                      <p className="sw-hint-small">No groups found on your Splitwise account.</p>
                    ) : (
                      <select value={swGroupId} onChange={e => setSwGroupId(e.target.value)}>
                        <option value="">— Choose a group —</option>
                        {swGroups.map(g => (
                          <option key={g.id} value={g.id}>{g.name} · {g.members?.length ?? 0} members</option>
                        ))}
                      </select>
                    )}
                  </div>

                  {swGroupId && (
                    <div className="form-group">
                      <div className="sw-members-header">
                        <label>Split between participants</label>
                        {swGroupMembers.length > 0 && (
                          <button
                            type="button"
                            className="sw-select-all-btn"
                            onClick={() => setSwSelectedMembers(
                              swSelectedMembers.length === swGroupMembers.length
                                ? [] : swGroupMembers.map(m => m.id)
                            )}
                          >
                            {swSelectedMembers.length === swGroupMembers.length ? 'Deselect all' : 'Select all'}
                          </button>
                        )}
                      </div>
                      {swGroupMembers.length === 0 ? (
                        <p className="sw-hint-small">No other members in this group.</p>
                      ) : (
                        <div className="sw-member-list">
                          {swGroupMembers.map(m => {
                            const name = `${m.first_name || ''}${m.last_name ? ' ' + m.last_name : ''}`.trim() || m.email
                            const selected = swSelectedMembers.includes(m.id)
                            return (
                              <label key={m.id} className={`sw-member-chip ${selected ? 'selected' : ''}`}>
                                <input type="checkbox" checked={selected} onChange={() => toggleMember(m.id)} />
                                <span className="sw-member-avatar">{(name[0] || '?').toUpperCase()}</span>
                                {name}
                              </label>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {swGroupId && swSelectedMembers.length > 0 && amount > 0 && (
                    <>
                      <div className="sw-split-type-toggle">
                        <button type="button" className={`sw-split-type-btn${swSplitType === 'equal' ? ' active' : ''}`} onClick={() => handleSplitTypeChange('equal')}>Equal</button>
                        <button type="button" className={`sw-split-type-btn${swSplitType === 'unequal' ? ' active' : ''}`} onClick={() => handleSplitTypeChange('unequal')}>Unequal</button>
                      </div>

                      {swSplitType === 'equal' ? (
                        <div className="split-preview">
                          <strong>Equal split ({groupSplitCount} people)</strong>
                          <div className="split-row"><span>👤 Each person's share</span><span>₹{groupEqualShare.toFixed(2)}</span></div>
                          <div className="split-row"><span>💸 Others owe me total</span><span>₹{(amount - groupEqualShare).toFixed(2)}</span></div>
                        </div>
                      ) : (
                        <div className="sw-unequal-section">
                          <div className="sw-unequal-list">
                            <div className="sw-unequal-row">
                              <span className="sw-unequal-name">You</span>
                              <div className="sw-unequal-input-wrap">
                                <span className="sw-unequal-prefix">₹</span>
                                <input type="number" className="sw-unequal-input" value={swUnequalShares['me'] ?? ''} onChange={e => setSwUnequalShares(prev => ({ ...prev, me: e.target.value }))} min="0" step="0.01" placeholder="0.00" />
                              </div>
                            </div>
                            {swGroupMembers.filter(m => swSelectedMembers.includes(m.id)).map(m => {
                              const name = `${m.first_name || ''}${m.last_name ? ' ' + m.last_name : ''}`.trim() || m.email
                              return (
                                <div key={m.id} className="sw-unequal-row">
                                  <span className="sw-unequal-name">{name}</span>
                                  <div className="sw-unequal-input-wrap">
                                    <span className="sw-unequal-prefix">₹</span>
                                    <input type="number" className="sw-unequal-input" value={swUnequalShares[String(m.id)] ?? ''} onChange={e => setSwUnequalShares(prev => ({ ...prev, [String(m.id)]: e.target.value }))} min="0" step="0.01" placeholder="0.00" />
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                          <div className={`sw-unequal-total${unequalValid ? ' valid' : unequalTotal > 0 ? ' invalid' : ''}`}>
                            <span>Assigned: ₹{unequalTotal.toFixed(2)} / ₹{amount.toFixed(2)}</span>
                            {!unequalValid && unequalTotal > 0 && (
                              <span className="sw-unequal-diff">
                                {unequalRemaining > 0 ? `₹${unequalRemaining.toFixed(2)} left` : `₹${Math.abs(unequalRemaining).toFixed(2)} over`}
                              </span>
                            )}
                            {unequalValid && <span className="sw-unequal-check">✓ Balanced</span>}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}

              {/* ── Friends mode ── */}
              {swMode === 'friends' && (
                <>
                  {/* Recent friends quick-toggle */}
                  {recentFriends.filter(rf => swFriends.find(f => f.id === rf.id)).length > 0 && (
                    <div className="sw-recent-row">
                      <span className="sw-recent-label">Recent</span>
                      {recentFriends.map(rf => {
                        if (!swFriends.find(f => f.id === rf.id)) return null
                        const selected = !!swSelectedFriends.find(f => f.id === rf.id)
                        return (
                          <button
                            key={rf.id}
                            type="button"
                            className={`sw-recent-chip ${selected ? 'active' : ''}`}
                            onClick={() => toggleFriend(rf)}
                          >
                            {rf.name}
                          </button>
                        )
                      })}
                    </div>
                  )}

                  <div className="form-group">
                    <label>Select Friends</label>
                    {swFriends.length === 0 ? (
                      <p className="sw-hint-small">No friends found on your Splitwise account.</p>
                    ) : (
                      <div className="sw-friend-select" ref={friendsDropdownRef}>
                        <button
                          type="button"
                          className="sw-friend-select-btn"
                          onClick={() => setSwFriendsOpen(o => !o)}
                        >
                          {swSelectedFriends.length === 0
                            ? '— Choose friends —'
                            : `${swSelectedFriends.length} friend${swSelectedFriends.length > 1 ? 's' : ''} selected`}
                          <span className="sw-chevron">{swFriendsOpen ? '▲' : '▼'}</span>
                        </button>
                        {swFriendsOpen && (
                          <div className="sw-friend-dropdown">
                            {swFriends.map(f => {
                              const name = `${f.first_name || ''}${f.last_name ? ' ' + f.last_name : ''}`.trim() || f.email
                              const selected = !!swSelectedFriends.find(x => x.id === f.id)
                              return (
                                <label key={f.id} className={`sw-friend-option ${selected ? 'selected' : ''}`}>
                                  <input type="checkbox" checked={selected} onChange={() => toggleFriend({ id: f.id, name })} />
                                  <span className="sw-friend-avatar">{(name[0] || '?').toUpperCase()}</span>
                                  {name}
                                </label>
                              )
                            })}
                          </div>
                        )}
                        {swSelectedFriends.length > 0 && (
                          <div className="sw-selected-tags">
                            {swSelectedFriends.map(f => (
                              <span key={f.id} className="sw-tag">
                                {f.name}
                                <button type="button" className="sw-tag-remove" onClick={() => toggleFriend(f)}>×</button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {swSelectedFriends.length > 0 && amount > 0 && (
                    <>
                      <div className="sw-split-type-toggle">
                        <button type="button" className={`sw-split-type-btn${swSplitType === 'equal' ? ' active' : ''}`} onClick={() => handleSplitTypeChange('equal')}>Equal</button>
                        <button type="button" className={`sw-split-type-btn${swSplitType === 'unequal' ? ' active' : ''}`} onClick={() => handleSplitTypeChange('unequal')}>Unequal</button>
                      </div>

                      <div className="form-group">
                        <label>Amount I paid (₹)</label>
                        <input
                          type="number"
                          value={swMyPaid}
                          onChange={e => setSwMyPaid(e.target.value)}
                          placeholder={`${amount.toFixed(2)} (full amount)`}
                          min="0"
                          max={amount}
                          step="0.01"
                        />
                      </div>

                      {swSplitType === 'equal' ? (
                        <div className="split-preview">
                          <strong>Split ({friendTotalPeople} people)</strong>
                          <div className="split-row"><span>👤 Each person owes</span><span>₹{friendEqualShare.toFixed(2)}</span></div>
                          <div className="split-row"><span>💳 I paid</span><span>₹{myPaidAmt.toFixed(2)}</span></div>
                          <div className="split-row"><span>💸 I'll receive back</span><span>₹{Math.max(0, myPaidAmt - friendEqualShare).toFixed(2)}</span></div>
                          {swSelectedFriends.map(f => (
                            <div key={f.id} className="split-row sw-friend-row">
                              <span>👥 {f.name} owes</span><span>₹{friendEqualShare.toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="sw-unequal-section">
                          <div className="sw-unequal-list">
                            <div className="sw-unequal-row">
                              <span className="sw-unequal-name">You</span>
                              <div className="sw-unequal-input-wrap">
                                <span className="sw-unequal-prefix">₹</span>
                                <input type="number" className="sw-unequal-input" value={swUnequalShares['me'] ?? ''} onChange={e => setSwUnequalShares(prev => ({ ...prev, me: e.target.value }))} min="0" step="0.01" placeholder="0.00" />
                              </div>
                            </div>
                            {swSelectedFriends.map(f => (
                              <div key={f.id} className="sw-unequal-row">
                                <span className="sw-unequal-name">{f.name}</span>
                                <div className="sw-unequal-input-wrap">
                                  <span className="sw-unequal-prefix">₹</span>
                                  <input type="number" className="sw-unequal-input" value={swUnequalShares[String(f.id)] ?? ''} onChange={e => setSwUnequalShares(prev => ({ ...prev, [String(f.id)]: e.target.value }))} min="0" step="0.01" placeholder="0.00" />
                                </div>
                              </div>
                            ))}
                          </div>
                          <div className={`sw-unequal-total${unequalValid ? ' valid' : unequalTotal > 0 ? ' invalid' : ''}`}>
                            <span>Assigned: ₹{unequalTotal.toFixed(2)} / ₹{amount.toFixed(2)}</span>
                            {!unequalValid && unequalTotal > 0 && (
                              <span className="sw-unequal-diff">
                                {unequalRemaining > 0 ? `₹${unequalRemaining.toFixed(2)} left` : `₹${Math.abs(unequalRemaining).toFixed(2)} over`}
                              </span>
                            )}
                            {unequalValid && <span className="sw-unequal-check">✓ Balanced</span>}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      <button type="submit" className="btn-add" disabled={submitting}>
        {submitting ? 'Adding…' : swSync ? '+ Add & Sync to Splitwise' : '+ Add Expense'}
      </button>
    </form>
  )
}
