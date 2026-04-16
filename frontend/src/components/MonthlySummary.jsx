const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                     'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function fmtMonth(str) {
  const [y, m] = str.split('-')
  return `${MONTH_NAMES[parseInt(m) - 1]} ${y}`
}

export default function MonthlySummary({ data }) {
  if (data.length === 0) {
    return (
      <div className="empty">
        <div className="empty-icon">📆</div>
        <p>No data across any month yet.</p>
      </div>
    )
  }

  const grandAmt      = data.reduce((s, d) => s + d.total_amount, 0)
  const grandPersonal = data.reduce((s, d) => s + d.total_personal, 0)
  const grandReceive  = data.reduce((s, d) => s + d.total_to_receive, 0)
  const grandTxns     = data.reduce((s, d) => s + d.count, 0)

  // Highlight highest-spend month
  const maxAmt = Math.max(...data.map(d => d.total_amount))

  return (
    <>
      <div className="stats-grid">
        <div className="stat-card red">
          <div className="stat-label">Grand Total</div>
          <div className="stat-value">₹{grandAmt.toFixed(2)}</div>
          <div className="stat-sub">{data.length} months · {grandTxns} txns</div>
        </div>
        <div className="stat-card green">
          <div className="stat-label">My Total Share</div>
          <div className="stat-value">₹{grandPersonal.toFixed(2)}</div>
          <div className="stat-sub">After all splits</div>
        </div>
        <div className="stat-card blue">
          <div className="stat-label">Total to Receive</div>
          <div className="stat-value">₹{grandReceive.toFixed(2)}</div>
          <div className="stat-sub">Cumulative</div>
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Month</th>
              <th>Transactions</th>
              <th>Total Paid</th>
              <th>My Share</th>
              <th>To Receive</th>
              <th>Spend Bar</th>
            </tr>
          </thead>
          <tbody>
            {data.map(d => {
              const barPct = maxAmt > 0 ? (d.total_amount / maxAmt) * 100 : 0
              return (
                <tr key={d.month}>
                  <td className="month-label">{fmtMonth(d.month)}</td>
                  <td>{d.count}</td>
                  <td className="amt-total">₹{d.total_amount.toFixed(2)}</td>
                  <td className="amt-personal">₹{d.total_personal.toFixed(2)}</td>
                  <td className="amt-receive">
                    {d.total_to_receive > 0 ? `₹${d.total_to_receive.toFixed(2)}` : '—'}
                  </td>
                  <td style={{ minWidth: 100 }}>
                    <div style={{
                      background: '#e5e2f5', borderRadius: 4, height: 8, overflow: 'hidden'
                    }}>
                      <div style={{
                        width: `${barPct.toFixed(1)}%`,
                        background: 'linear-gradient(90deg,#8b5cf6,#5b4fcf)',
                        height: '100%', borderRadius: 4,
                        transition: 'width 0.4s ease'
                      }} />
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>TOTAL</td>
              <td>{grandTxns}</td>
              <td>₹{grandAmt.toFixed(2)}</td>
              <td>₹{grandPersonal.toFixed(2)}</td>
              <td>₹{grandReceive.toFixed(2)}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}
