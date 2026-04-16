import { useState, useEffect } from 'react'

const EXPENSE_TYPES = ['Grocery', 'Travel', 'Food', 'Dineout', 'Shopping', 'Extra', 'Investment']

function getDefaultDate(year, month) {
  const today = new Date()
  if (today.getFullYear() === year && today.getMonth() + 1 === month) {
    return `${year}-${String(month).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  }
  return `${year}-${String(month).padStart(2, '0')}-01`
}

export default function ExpenseForm({ onAdd, selectedYear, selectedMonth }) {
  const [form, setForm] = useState({
    date: getDefaultDate(selectedYear, selectedMonth),
    amount: '',
    type: 'Grocery',
    split_count: 1,
    description: '',
  })
  const [submitting, setSubmitting] = useState(false)

  // Update date when month/year changes
  useEffect(() => {
    setForm(prev => ({ ...prev, date: getDefaultDate(selectedYear, selectedMonth) }))
  }, [selectedYear, selectedMonth])

  // When type changes to Investment, lock split to 1
  const handleChange = (e) => {
    const { name, value } = e.target
    setForm(prev => {
      const next = { ...prev, [name]: value }
      if (name === 'type' && value === 'Investment') {
        next.split_count = 1
      }
      if (name === 'split_count') {
        next.split_count = Math.max(1, Math.min(50, parseInt(value) || 1))
      }
      return next
    })
  }

  const isInvestment = form.type === 'Investment'
  const amount = parseFloat(form.amount) || 0
  const split = isInvestment ? 1 : (parseInt(form.split_count) || 1)
  const personalAmt = amount > 0 ? (amount / split) : 0
  const toReceive = amount > 0 ? (amount - personalAmt) : 0

  // Date range constraints
  const lastDay = new Date(selectedYear, selectedMonth, 0).getDate()
  const minDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-01`
  const maxDate = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!amount || amount <= 0) return
    setSubmitting(true)
    const ok = await onAdd({
      date: form.date,
      amount,
      type: form.type,
      split_count: split,
      description: form.description.trim() || null,
    })
    if (ok) {
      setForm(prev => ({ ...prev, amount: '', split_count: 1, description: '' }))
    }
    setSubmitting(false)
  }

  return (
    <form className="expense-form" onSubmit={handleSubmit} autoComplete="off">
      <div className="form-group">
        <label>Date</label>
        <input
          type="date"
          name="date"
          value={form.date}
          min={minDate}
          max={maxDate}
          onChange={handleChange}
          required
        />
      </div>

      <div className="form-group">
        <label>Expense Type</label>
        <select name="type" value={form.type} onChange={handleChange}>
          {EXPENSE_TYPES.map(t => (
            <option key={t} value={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <label>Amount (₹)</label>
        <input
          type="number"
          name="amount"
          value={form.amount}
          onChange={handleChange}
          placeholder="0.00"
          min="0.01"
          step="0.01"
          required
        />
      </div>

      {isInvestment ? (
        <div className="investment-note">
          📈 Investment is always your own — split locked to 1.
        </div>
      ) : (
        <div className="form-group">
          <label>Split Between (people)</label>
          <input
            type="number"
            name="split_count"
            value={form.split_count}
            onChange={handleChange}
            min="1"
            max="50"
          />
        </div>
      )}

      {amount > 0 && !isInvestment && split > 1 && (
        <div className="split-preview">
          <strong>Split Preview ({split} people)</strong>
          <div className="split-row">
            <span>💳 My share</span>
            <span>₹{personalAmt.toFixed(2)}</span>
          </div>
          <div className="split-row">
            <span>💸 To receive back</span>
            <span>₹{toReceive.toFixed(2)}</span>
          </div>
        </div>
      )}

      {amount > 0 && isInvestment && (
        <div className="split-preview">
          <div className="split-row">
            <span>📈 Full investment</span>
            <span>₹{amount.toFixed(2)}</span>
          </div>
        </div>
      )}

      <div className="form-group">
        <label>Description (optional)</label>
        <input
          type="text"
          name="description"
          value={form.description}
          onChange={handleChange}
          placeholder="e.g. Weekly groceries"
          maxLength={120}
        />
      </div>

      <button type="submit" className="btn-add" disabled={submitting}>
        {submitting ? 'Adding…' : '+ Add Expense'}
      </button>
    </form>
  )
}
