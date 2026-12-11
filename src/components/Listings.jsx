import { useRef, useState } from 'react'
import FlightDetail from './FlightDetail'
import StayDetail from './StayDetail'
import './Listings.css'

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const ICON = { flight: '✈', hotel: '🛏', restaurant: '🍽', activity: '📍' }
const TITLE = { flight: 'Pick your flight', hotel: 'Pick where you stay', restaurant: 'Pick a place to eat', activity: 'Pick an activity' }

// 12-hour times and short dates, e.g. "10:15 PM" and "Fri, Mar 12".
const time12 = (iso) => iso ? new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' }) : ''
const day = (iso) => iso ? new Date(iso).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : ''
const code = (place) => (String(place || '').match(/\(([A-Z]{3})\)/) || [])[1] || String(place || '').slice(0, 3).toUpperCase()
const DAY1 = { 'full-day': 'Lands early: full first day', 'half-day': 'Lands midday: afternoon free', 'evening-only': 'Lands late: easy first evening' }
const LASTDAY = { 'morning-only': 'Leaves after lunch: morning free', none: 'Leaves early: no plans that day' }

// A flight card laid out like a ticket: big times, airports, date, stops and length.
export function FlightTicket({ f }) {
  const nextDay = f.arrival_time && f.departure_time && f.arrival_time.slice(0, 10) !== f.departure_time.slice(0, 10)
  const note = f.leg === 'back' ? LASTDAY[f.last_day] : DAY1[f.first_day]
  return (
    <div className="ticket">
      <div className="ticket-date">{day(f.departure_time)}</div>
      <div className="ticket-row">
        <div className="ticket-end"><b>{time12(f.departure_time)}</b><span>{code(f.from)}</span></div>
        <div className="ticket-mid">
          <small>{f.duration_hours} h</small>
          <i />
          <small>{f.stops ? `${f.stops} stop${f.stops > 1 ? 's' : ''}` : 'Direct'}</small>
        </div>
        <div className="ticket-end right"><b>{time12(f.arrival_time)}{nextDay && <sup>+1</sup>}</b><span>{code(f.to)}</span></div>
      </div>
      {note && <p className="ticket-note">{note}</p>}
    </div>
  )
}

// Photo with its own little arrows when a real listing has several pictures (like Airbnb).
function Photos({ o, icon, badge }) {
  const pics = o.photos?.length ? o.photos : o.image ? [o.image] : []
  const [n, setN] = useState(0)
  const go = (e, d) => { e.stopPropagation(); setN((n + d + pics.length) % pics.length) }
  return (
    <div className="listing-photo" style={pics.length ? { backgroundImage: `url("${pics[n]}")` } : undefined}>
      {!pics.length && <span>{icon}</span>}
      {badge}
      {pics.length > 1 && <>
        <button type="button" className="ph-arrow l" onClick={(e) => go(e, -1)} aria-label="Previous photo">‹</button>
        <button type="button" className="ph-arrow r" onClick={(e) => go(e, 1)} aria-label="Next photo">›</button>
        <div className="ph-dots">{pics.map((_, i) => <i key={i} className={i === n ? 'on' : ''} />)}</div>
      </>}
    </div>
  )
}

// Listings Otto wants the traveler to choose from (flights, hotels, …). Picking one tells Otto.
function Listings({ pending, onPick, onPickFlight, onPickStay, disabled }) {
  const [open, setOpen] = useState(null)
  const row = useRef(null)
  const slide = (d) => row.current?.scrollBy({ left: d * row.current.clientWidth * 0.85, behavior: 'smooth' })
  if (!pending?.options?.length) return null
  const back = pending.leg === 'back'
  const pickMsg = (o) => (pending.kind === 'flight'
    ? `I'll take the ${o.name} flight ${back ? 'back' : 'there'} (option ${o.id})${back ? `, ${money(o.price)} round trip` : ''}.`
    : `I'll take ${o.name} for ${money(o.price)}.`)
  const cheapest = Math.min(...pending.options.map((o) => o.price))
  return (
    <div className={"listings listings-" + pending.kind}>
      <h4>{pending.prompt || (pending.kind === 'flight' ? (back ? 'Pick your flight back' : 'Pick your flight there') : TITLE[pending.kind])}{pending.day_number ? ` · Day ${pending.day_number}` : ''}</h4>
      <div className="carousel">
      <button type="button" className="car-arrow l" onClick={() => slide(-1)} aria-label="Previous">←</button>
      <div className="listings-row" ref={row}>
        {pending.options.map((o) => (
          <article key={o.id} className={'listing kind-' + pending.kind + (o.flight || o.real ? ' clickable' : '')}
            onClick={o.flight || o.real ? () => setOpen(o) : undefined}
            role={o.flight || o.real ? 'button' : undefined} tabIndex={o.flight || o.real ? 0 : undefined}
            onKeyDown={o.flight || o.real ? (e) => e.key === 'Enter' && setOpen(o) : undefined}>
            <Photos o={o} icon={ICON[pending.kind]} badge={o.over_budget ? <em className="over">Over budget</em> : o.price === cheapest && pending.options.length > 1 && <em>Lowest price</em>} />
            <div className="listing-body">
              <b>{o.flight ? o.flight.airline : o.name}</b>
              {(o.rating || o.type) && <small className="listing-meta">
                {o.rating && <span className="stars">★ {Number(o.rating).toFixed(1)}{o.reviews ? ` (${o.reviews.toLocaleString()})` : ''}</span>}
                {o.type && <span>{o.type}</span>}
              </small>}
              {pending.kind === 'hotel' && !o.real && <small className="listing-suggested">Suggested by Otto · not a live listing</small>}
              {o.area && <small>{o.area}</small>}
              {o.flight ? <FlightTicket f={o.flight} /> : o.description && <p>{o.description}</p>}
              <div className="listing-foot">
                <span>{money(o.price)}<small>{pending.kind === 'hotel' ? (o.nightly ? ` total · $${Math.round(o.nightly)}/night` : ' total') : pending.kind === 'flight' ? (back ? ' round trip' : ' round trip from') : ''}</small></span>
                {o.flight && <span className="listing-more">Details</span>}
                {o.real && <span className="listing-more">Look inside</span>}
                {o.link && !o.real && <a className="listing-more" href={o.link} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>View listing ↗</a>}
                <button className="btn btn-accent sm" disabled={disabled}
                  onClick={(e) => { e.stopPropagation(); o.flight && onPickFlight ? onPickFlight(o) : o.real && onPickStay ? onPickStay(o) : onPick(pickMsg(o)) }}>Choose</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <button type="button" className="car-arrow r" onClick={() => slide(1)} aria-label="Next">→</button>
      </div>
      {open && open.real && <StayDetail stay={open} disabled={disabled} onClose={() => setOpen(null)} onPick={() => (onPickStay ? onPickStay(open) : onPick(pickMsg(open)))} />}
      {open && open.flight && <FlightDetail option={open} back={back} disabled={disabled} onClose={() => setOpen(null)} onPick={() => (onPickFlight ? onPickFlight(open) : onPick(pickMsg(open)))} />}
      <button className="listings-any" disabled={disabled} onClick={() => {
        if (pending.kind === 'flight' && onPickFlight) {
          // Best value: cheapest, with each stop counted as $60 of hassle.
          const best = [...pending.options].sort((a, b) => (a.price + 60 * (a.flight?.stops || 0)) - (b.price + 60 * (b.flight?.stops || 0)))[0]
          onPickFlight(best, true)
        } else onPick('You choose the best value for me.')
      }}>
        Not sure? Let Otto choose →
      </button>
    </div>
  )
}

export default Listings
