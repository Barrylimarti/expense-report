import { useState, useMemo } from 'react'

const EXPENSE_TYPES = ['Grocery', 'Travel', 'Food', 'Dineout', 'Shopping', 'Extra', 'Investment', 'Bills', 'Trip', 'Rent']

function typeBadge(type) {
  return `badge badge-${type.toLowerCase()}`
}

const SORT_FIELDS = {
  date:             (a, b) => a.date.localeCompare(b.date),
  amount:           (a, b) => a.amount - b.amount,
  personal_amount:  (a, b) => a.personal_amount - b.personal_amount,
  amount_to_receive:(a, b) => a.amount_to_receive - b.amount_to_receive,
  type:             (a, b) => a.type.localeCompare(b.type),
}

export default function ExpenseTable({ expenses, onDelete }) {
  const [typeFilter,    setTypeFilter]    = useState('All')

  // Derive unique types from actual data; predefined types first, then any custom ones
  const availableTypes = useMemo(() => {
    const custom = [...new Set(expenses.map(e => e.type))]
      .filter(t => !EXPENSE_TYPES.includes(t))
      .sort()
    return [...EXPENSE_TYPES, ...custom]
  }, [expenses])
  const [splitFilter,   setSplitFilter]   = useState('All')  // All | Split | Solo
  const [minAmt,        setMinAmt]        = useState('')
  const [maxAmt,        setMaxAmt]        = useState('')
  const [search,        setSearch]        = useState('')
  const [sortField,     setSortField]     = useState('date')
  const [sortDir,       setSortDir]       = useState('asc')

  const filtered = useMemo(() => {
    let rows = [...expenses]

    if (typeFilter !== 'All')
      rows = rows.filter(e => e.type === typeFilter)

    if (splitFilter === 'Split')
      rows = rows.filter(e => e.split_count > 1)
    else if (splitFilter === 'Solo')
      rows = rows.filter(e => e.split_count === 1)

    if (minAmt !== '')
      rows = rows.filter(e => e.amount >= parseFloat(minAmt))
    if (maxAmt !== '')
      rows = rows.filter(e => e.amount <= parseFloat(maxAmt))

    if (search.trim())
      rows = rows.filter(e =>
        (e.description || '').toLowerCase().includes(search.toLowerCase()) ||
        e.type.toLowerCase().includes(search.toLowerCase()) ||
        e.date.includes(search)
      )

    const cmp = SORT_FIELDS[sortField] || SORT_FIELDS.date
    rows.sort((a, b) => sortDir === 'asc' ? cmp(a, b) : cmp(b, a))

    return rows
  }, [expenses, typeFilter, splitFilter, minAmt, maxAmt, search, sortField, sortDir])

  const toggleSort = (field) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc')
    else { setSortField(field); setSortDir('asc') }
  }

  const sortIcon = (field) => {
    if (sortField !== field) return <span className="sort-icon sort-inactive">⇅</span>
    return <span className="sort-icon">{sortDir === 'asc' ? '↑' : '↓'}</span>
  }

  const clearFilters = () => {
    setTypeFilter('All'); setSplitFilter('All')
    setMinAmt(''); setMaxAmt(''); setSearch('')
    setSortField('date'); setSortDir('asc')
  }

  const isFiltered = typeFilter !== 'All' || splitFilter !== 'All' ||
    minAmt !== '' || maxAmt !== '' || search.trim() !== ''

  // Stats always based on visible (filtered) rows
  const totalAmt      = filtered.reduce((s, e) => s + e.amount, 0)
  const totalPersonal = filtered.reduce((s, e) => s + e.personal_amount, 0)
  const totalReceive  = filtered.reduce((s, e) => s + e.amount_to_receive, 0)
  const investTotal   = filtered.filter(e => e.type === 'Investment').reduce((s, e) => s + e.personal_amount, 0)
  const spendTotal    = totalPersonal - investTotal

  const allEmpty = expenses.length === 0
  const filteredEmpty = filtered.length === 0

  if (allEmpty) {
    return (
      <div className="empty">
        <div className="empty-icon">📭</div>
        <p>No expenses for this month yet.</p>
      </div>
    )
  }

  return (
    <>
      {/* ── Filter bar ── */}
      <div className="filter-bar">
        <div className="filter-row">
          <div className="filter-group">
            <label>Type</label>
            <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}>
              <option value="All">All types</option>
              {availableTypes.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>

          <div className="filter-group">
            <label>Split</label>
            <select value={splitFilter} onChange={e => setSplitFilter(e.target.value)}>
              <option value="All">All</option>
              <option value="Split">Split only</option>
              <option value="Solo">Solo only</option>
            </select>
          </div>

          <div className="filter-group">
            <label>Min ₹</label>
            <input
              type="number" placeholder="0"
              value={minAmt} onChange={e => setMinAmt(e.target.value)}
              min="0" style={{ width: 90 }}
            />
          </div>

          <div className="filter-group">
            <label>Max ₹</label>
            <input
              type="number" placeholder="∞"
              value={maxAmt} onChange={e => setMaxAmt(e.target.value)}
              min="0" style={{ width: 90 }}
            />
          </div>

          <div className="filter-group filter-search">
            <label>Search</label>
            <input
              type="text" placeholder="description, type, date…"
              value={search} onChange={e => setSearch(e.target.value)}
            />
          </div>

          {isFiltered && (
            <button className="btn-clear-filters" onClick={clearFilters} title="Clear all filters">
              ✕ Clear
            </button>
          )}
        </div>

        <div className="filter-meta">
          Showing <strong>{filtered.length}</strong> of <strong>{expenses.length}</strong> transactions
          {isFiltered && <span className="filter-active-hint"> (filtered)</span>}
        </div>
      </div>

      {/* ── Stat cards ── */}
      <div className="stats-grid">
        <div className="stat-card red">
          <div className="stat-label">Total Paid</div>
          <div className="stat-value">₹{totalAmt.toFixed(2)}</div>
          <div className="stat-sub">{filtered.length} transactions</div>
        </div>
        <div className="stat-card green">
          <div className="stat-label">My Actual Expense</div>
          <div className="stat-value">₹{totalPersonal.toFixed(2)}</div>
          <div className="stat-sub">After splits</div>
        </div>
        <div className="stat-card orange">
          <div className="stat-label">Spend</div>
          <div className="stat-value">₹{spendTotal.toFixed(2)}</div>
          <div className="stat-sub">Excl. investments</div>
        </div>
        <div className="stat-card blue">
          <div className="stat-label">To Receive Back</div>
          <div className="stat-value">₹{totalReceive.toFixed(2)}</div>
          <div className="stat-sub">From others</div>
        </div>
        {investTotal > 0 && (
          <div className="stat-card teal">
            <div className="stat-label">Investments</div>
            <div className="stat-value">₹{investTotal.toFixed(2)}</div>
            <div className="stat-sub">This view</div>
          </div>
        )}
      </div>

      {/* ── Table ── */}
      {filteredEmpty ? (
        <div className="empty">
          <div className="empty-icon">🔍</div>
          <p>No results match the current filters.</p>
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="th-sort" onClick={() => toggleSort('date')}>
                  Date {sortIcon('date')}
                </th>
                <th className="th-sort" onClick={() => toggleSort('type')}>
                  Type {sortIcon('type')}
                </th>
                <th className="th-sort" onClick={() => toggleSort('amount')}>
                  Amount {sortIcon('amount')}
                </th>
                <th>Split</th>
                <th className="th-sort" onClick={() => toggleSort('personal_amount')}>
                  My Share {sortIcon('personal_amount')}
                </th>
                <th className="th-sort" onClick={() => toggleSort('amount_to_receive')}>
                  To Receive {sortIcon('amount_to_receive')}
                </th>
                <th>Description</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(e => (
                <tr key={e.id}>
                  <td>{e.date}</td>
                  <td><span className={typeBadge(e.type)}>{e.type}</span></td>
                  <td className="amt-total">₹{e.amount.toFixed(2)}</td>
                  <td>
                    {e.split_count > 1
                      ? <span className="split-chip">1 of {e.split_count}</span>
                      : <span style={{ color: '#bbb', fontSize: '0.82rem' }}>—</span>
                    }
                  </td>
                  <td className="amt-personal">₹{e.personal_amount.toFixed(2)}</td>
                  <td className="amt-receive">
                    {e.amount_to_receive > 0 ? `₹${e.amount_to_receive.toFixed(2)}` : '—'}
                  </td>
                  <td>
                    <span className="desc-text" title={e.description || ''}>
                      {e.description || '—'}
                    </span>
                  </td>
                  <td>
                    <button className="btn-del" onClick={() => onDelete(e.id)} title="Delete">
                      🗑
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}>TOTAL {isFiltered && '(filtered)'}</td>
                <td>₹{totalAmt.toFixed(2)}</td>
                <td></td>
                <td>₹{totalPersonal.toFixed(2)}</td>
                <td>₹{totalReceive.toFixed(2)}</td>
                <td colSpan={2}></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </>
  )
}
