import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import './FlightDetail.css'

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const when = (iso) => {
  if (!iso) return { time: '—', date: '' }
  const d = new Date(iso)
  return {
    time: d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
    date: d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
  }
}
const SHAPE = {
  'full-day': 'You land early: Day 1 is a full day.',
  'half-day': 'You land around midday: Day 1 starts in the afternoon.',
  'afternoon-and-evening': 'You land around midday: Day 1 starts in the afternoon.',
  'evening-only': 'You land late: Day 1 is a soft landing (hotel + an easy dinner).',
  none: 'You land overnight: nothing is planned on Day 1.',
}
const LAST = {
  'full-day': 'Your flight home is late: the last day is a full day.',
  'morning-only': 'Your flight home leaves in the afternoon: the last day is mornings only.',
  none: 'Your flight home is early: nothing is planned on the last day.',
}

// One flight (there or back), opened by clicking its card.
function FlightDetail({ option, back, onClose, onPick, disabled }) {
  const f = option.flight || {}
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const dep = when(f.departure_time), arr = when(f.arrival_time)
  const overnight = f.departure_time && f.arrival_time && f.arrival_time.slice(0, 10) !== f.departure_time.slice(0, 10)
  const stops = f.stops ? `${f.stops} stop${f.stops > 1 ? 's' : ''}` : 'Direct'

  return createPortal(
    <div className="fd-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fd" role="dialog" aria-label={`${f.airline} flight details`}>
        <button className="fd-close" onClick={onClose} aria-label="Close">✕</button>
        <header>
          <span className="pill">{back ? 'Flight back' : 'Flight there'} · {f.airline || option.name}</span>
          <h2>{f.from} <span>→</span> {f.to}</h2>
          <p>{stops} · {f.duration_hours} h</p>
        </header>

        <section className="fd-leg">
          <h4>{back ? 'Flying home' : 'Flying out'}</h4>
          <div className="fd-times">
            <div><b>{dep.time}</b><span>{dep.date}</span><small>{f.from}</small></div>
            <div className="fd-line"><i />{f.stops ? <em>{stops}</em> : <em>direct</em>}<i /><small>{f.duration_hours} h</small></div>
            <div><b>{arr.time}{overnight && <sup>+1</sup>}</b><span>{arr.date}</span><small>{f.to}</small></div>
          </div>
        </section>

        <section className="fd-shape">
          <h4>How this flight shapes your trip</h4>
          {back
            ? <p>🛫 {LAST[f.last_day] || `Last day: ${f.last_day}`}</p>
            : <p>🛬 {SHAPE[f.first_day] || `Day 1: ${f.first_day}`}</p>}
        </section>

        <footer>
          <div><b>{money(option.price)}</b><span>{back ? 'round trip total, per traveler' : 'round trip from, per traveler'}</span></div>
          {f.booking_url && <a className="btn btn-ghost sm" href={f.booking_url} target="_blank" rel="noreferrer">Compare on Google Flights ↗</a>}
          <button className="btn btn-accent" disabled={disabled} onClick={() => { onPick(); onClose() }}>
            {back ? 'Choose this flight back' : 'Choose this flight there'}
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

export default FlightDetail
