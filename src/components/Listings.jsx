import { useState } from 'react'
import FlightDetail from './FlightDetail'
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
function FlightTicket({ f }) {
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

// Listings Otto wants the traveler to choose from (flights, hotels, …). Picking one tells Otto.
function Listings({ pending, onPick, disabled }) {
  const [open, setOpen] = useState(null)
  if (!pending?.options?.length) return null
  const back = pending.leg === 'back'
  const pickMsg = (o) => (pending.kind === 'flight'
    ? `I'll take the ${o.name} flight ${back ? 'back' : 'there'} (option ${o.id})${back ? `, ${money(o.price)} round trip` : ''}.`
    : `I'll take ${o.name} for ${money(o.price)}.`)
  const cheapest = Math.min(...pending.options.map((o) => o.price))
  return (
    <div className={"listings listings-" + pending.kind}>
      <h4>{pending.prompt || (pending.kind === 'flight' ? (back ? 'Pick your flight back' : 'Pick your flight there') : TITLE[pending.kind])}{pending.day_number ? ` · Day ${pending.day_number}` : ''}</h4>
      <div className="listings-row">
        {pending.options.map((o) => (
          <article key={o.id} className={'listing kind-' + pending.kind + (o.flight ? ' clickable' : '')}
            onClick={o.flight ? () => setOpen(o) : undefined}
            role={o.flight ? 'button' : undefined} tabIndex={o.flight ? 0 : undefined}
            onKeyDown={o.flight ? (e) => e.key === 'Enter' && setOpen(o) : undefined}>
            <div className="listing-photo" style={o.image ? { backgroundImage: `url("${o.image}")` } : undefined}>
              {!o.image && <span>{ICON[pending.kind]}</span>}
              {o.price === cheapest && pending.options.length > 1 && <em>Lowest price</em>}
            </div>
            <div className="listing-body">
              <b>{o.flight ? o.flight.airline : o.name}</b>
              {o.area && <small>{o.area}</small>}
              {o.flight ? <FlightTicket f={o.flight} /> : o.description && <p>{o.description}</p>}
              <div className="listing-foot">
                <span>{money(o.price)}<small>{pending.kind === 'hotel' ? ' total' : pending.kind === 'flight' ? (back ? ' round trip' : ' round trip from') : ''}</small></span>
                {o.flight && <span className="listing-more">Details</span>}
                <button className="btn btn-accent sm" disabled={disabled}
                  onClick={(e) => { e.stopPropagation(); onPick(pickMsg(o)) }}>Choose</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {open && <FlightDetail option={open} back={back} disabled={disabled} onClose={() => setOpen(null)} onPick={() => onPick(pickMsg(open))} />}
      <button className="listings-any" disabled={disabled} onClick={() => onPick(pending.kind === 'flight' ? `You choose the best-value flight ${back ? 'back' : 'there'} for me.` : 'You choose the best value for me.')}>
        Not sure? Let Otto choose →
      </button>
    </div>
  )
}

export default Listings
