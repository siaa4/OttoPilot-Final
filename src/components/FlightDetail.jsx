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
  'afternoon-and-evening': 'You land around midday: Day 1 starts in the afternoon.',
  'evening-only': 'You land late: Day 1 is a soft landing (hotel + an easy dinner).',
  none: 'You land overnight: nothing is planned on Day 1.',
}
const LAST = {
  'full-day': 'Your flight home is late: the last day is a full day.',
  'morning-only': 'Your flight home leaves in the afternoon: the last day is mornings only.',
  none: 'Your flight home is early: nothing is planned on the last day.',
}

// Everything about one flight option, opened by clicking its card.
function FlightDetail({ option, onClose, onPick, disabled }) {
  const f = option.flight || {}
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  const [from, to] = (f.route || '').replace(/\s*\(round trip\)/, '').split(' -> ')
  const out = when(f.departure_time), land = when(f.arrival_time), back = when(f.return_departure_time), home = when(f.return_arrival_time)
  const rStops = f.return_stops ?? f.stops, rHours = f.return_duration_hours ?? f.duration_hours
  const backOvernight = f.return_departure_time && f.return_arrival_time && f.return_arrival_time.slice(0, 10) !== f.return_departure_time.slice(0, 10)
  const overnight = f.departure_time && f.arrival_time && f.arrival_time.slice(0, 10) !== f.departure_time.slice(0, 10)

  return createPortal(
    <div className="fd-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="fd" role="dialog" aria-label={`${f.airline} flight details`}>
        <button className="fd-close" onClick={onClose} aria-label="Close">✕</button>
        <header>
          <span className="pill">{f.airline || option.name}</span>
          <h2>{from} <span>→</span> {to}</h2>
          <p>Round trip · flight out and flight home, one price</p>
        </header>

        <section className="fd-leg">
          <h4>Outbound · {f.airline}</h4>
          <div className="fd-times">
            <div><b>{out.time}</b><span>{out.date}</span><small>{from}</small></div>
            <div className="fd-line">
              <i />{f.stops ? <em>{f.stops} stop</em> : <em>direct</em>}<i />
              <small>{f.duration_hours} h</small>
            </div>
            <div><b>{land.time}{overnight && <sup>+1</sup>}</b><span>{land.date}</span><small>{to}</small></div>
          </div>
        </section>

        <section className="fd-leg">
          <h4>Return{f.return_airline && f.return_airline !== f.airline ? ` · ${f.return_airline}` : ''}</h4>
          <div className="fd-times">
            <div><b>{back.time}</b><span>{back.date}</span><small>{to}</small></div>
            <div className="fd-line"><i />{rStops ? <em>{rStops} stop</em> : <em>direct</em>}<i /><small>{rHours} h</small></div>
            {f.return_arrival_time
              ? <div><b>{home.time}{backOvernight && <sup>+1</sup>}</b><span>{home.date}</span><small>{from}</small></div>
              : <div><b>{from}</b><span>home</span></div>}
          </div>
        </section>

        <section className="fd-shape">
          <h4>How this flight shapes your trip</h4>
          <p>🛬 {SHAPE[f.trip_shape?.first_day] || `Day 1: ${f.trip_shape?.first_day}`}</p>
          <p>🛫 {LAST[f.trip_shape?.last_day] || `Last day: ${f.trip_shape?.last_day}`}</p>
        </section>

        <footer>
          <div><b>{money(option.price)}</b><span>round trip, per traveler</span></div>
          {f.booking_url && <a className="btn btn-ghost sm" href={f.booking_url} target="_blank" rel="noreferrer">Compare on Google Flights ↗</a>}
          <button className="btn btn-accent" disabled={disabled} onClick={() => { onPick(); onClose() }}>Choose this flight</button>
        </footer>
        {f.source === 'mock' && <p className="fd-note">Sample flight data for the demo. Real fares need a flight API key.</p>}
      </div>
    </div>,
    document.body,
  )
}

export default FlightDetail
