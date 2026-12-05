import { DAY_COLORS } from './TripMap'

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const TYPE = { flight: ['Flights', '#0f1419'], hotel: ['Stays', '#2563eb'], restaurant: ['Food', '#ff5a36'],
  activity: ['Activities', '#16a34a'] }

// Where the money goes: a donut by category (plus what's left) and a bar per day.
function BudgetView({ itin }) {
  const byType = itin.by_type || {}
  const slices = Object.entries(byType).filter(([, v]) => v > 0)
    .map(([k, v]) => ({ label: TYPE[k]?.[0] || k, color: TYPE[k]?.[1] || '#888', value: v }))
  if (itin.remaining > 0) slices.push({ label: 'Left', color: '#e4e0d8', value: itin.remaining })
  const total = slices.reduce((a, s) => a + s.value, 0) || 1

  const R = 70, C = 2 * Math.PI * R
  let acc = 0
  const maxDay = Math.max(1, ...itin.days.map((d) => d.spent))

  return (
    <div className="tv-budget">
      <div className="tv-donut">
        <svg viewBox="0 0 200 200">
          {slices.map((s) => {
            const len = (s.value / total) * C
            const el = <circle key={s.label} cx="100" cy="100" r={R} fill="none" stroke={s.color} strokeWidth="26"
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 100 100)" />
            acc += len
            return el
          })}
          <text x="100" y="96" textAnchor="middle" className="tv-donut-big">{money(itin.spent)}</text>
          <text x="100" y="118" textAnchor="middle" className="tv-donut-small">of {money(itin.budget)}</text>
        </svg>
        <ul>
          {slices.map((s) => (
            <li key={s.label}><i style={{ background: s.color }} /> {s.label}
              <b>{money(s.value)}</b><small>{Math.round((s.value / total) * 100)}%</small></li>
          ))}
        </ul>
      </div>
      <div className="tv-bars">
        <h3>Spend per day</h3>
        {itin.days.map((d) => (
          <div key={d.day_number} className="tv-bar-row">
            <span>Day {d.day_number}</span>
            <div><i style={{ width: `${(d.spent / maxDay) * 100}%`, background: DAY_COLORS[(d.day_number - 1) % DAY_COLORS.length] }} /></div>
            <b>{money(d.spent)}</b>
          </div>
        ))}
        <p className="pl-muted">The budget is enforced by the database: Otto can't add anything that would push the trip over.</p>
      </div>
    </div>
  )
}

export default BudgetView
