const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

export default function DailySummary({ data, month, year }) {
  if (data.length === 0) {
    return (
      <div className="empty">
        <div className="empty-icon">📅</div>
        <p>No data for {MONTH_NAMES[month - 1]} {year}.</p>
      </div>
    )
  }

  const totalAmt      = data.reduce((s, d) => s + d.total_amount, 0)
  const totalPersonal = data.reduce((s, d) => s + d.total_personal, 0)
  const totalReceive  = data.reduce((s, d) => s + d.total_to_receive, 0)
  const totalTxns     = data.reduce((s, d) => s + d.count, 0)

  return (
    <>
      <div className="stats-grid">
        <div className="stat-card red">
          <div className="stat-label">Month Total</div>
          <div className="stat-value">₹{totalAmt.toFixed(2)}</div>
          <div className="stat-sub">{totalTxns} transactions</div>
        </div>
        <div className="stat-card green">
          <div className="stat-label">My Actual Share</div>
          <div className="stat-value">₹{totalPersonal.toFixed(2)}</div>
          <div className="stat-sub">After splits</div>
        </div>
        <div className="stat-card blue">
          <div className="stat-label">To Receive Back</div>
          <div className="stat-value">₹{totalReceive.toFixed(2)}</div>
          <div className="stat-sub">This month</div>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Transactions</th>
              <th>Total Paid</th>
              <th>My Share</th>
              <th>To Receive</th>
            </tr>
          </thead>
          <tbody>
            {data.map(d => (
              <tr key={d.date}>
                <td style={{ fontWeight: 600 }}>{d.date}</td>
                <td>{d.count}</td>
                <td className="amt-total">₹{d.total_amount.toFixed(2)}</td>
                <td className="amt-personal">₹{d.total_personal.toFixed(2)}</td>
                <td className="amt-receive">
                  {d.total_to_receive > 0 ? `₹${d.total_to_receive.toFixed(2)}` : '—'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>TOTAL</td>
              <td>{totalTxns}</td>
              <td>₹{totalAmt.toFixed(2)}</td>
              <td>₹{totalPersonal.toFixed(2)}</td>
              <td>₹{totalReceive.toFixed(2)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}
