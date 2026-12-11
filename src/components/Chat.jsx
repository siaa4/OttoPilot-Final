import { useEffect, useRef, useState } from 'react'
import { api, useTrip } from '../trip'
import ItemCard, { DayDone, useDecide, visibleDays } from './ItemCard'
import Listings, { FlightTicket } from './Listings'
import TripList from './TripList'
import Ideas from './Ideas'
import Share from './Share'
import PlaceInput from './PlaceInput'
import DateInput from './DateInput'
import { loadAirports, searchAirports } from '../airports'
const today = () => new Date().toISOString().slice(0, 10)
import './Chat.css'

const starters = [
  'What should I not miss here?',
  'Make Day 2 more relaxed',
  'Find a cheaper dinner for Day 1',
  'What should I pack?',
]

function TripStart({ place }) {
  const { createTrip } = useTrip()
  const [f, setF] = useState({
    origin: '', city: place?.city || '', country: place?.country || '',
    start: '', end: '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)
  useEffect(() => {
    if (!place) return
    loadAirports().then(() => {
      const a = searchAirports(place.city, 1)[0]
      if (a) { setTo(a); setF((x) => ({ ...x, city: `${a.city || a.name} (${a.code})` })) }
    })
  }, [place])
  async function go(e) {
    e.preventDefault()
    if (from && to && (!f.start || !f.end)) { setErr('Add your travel dates.'); return }
    if (!from || !to) { setErr(`Pick ${!from ? 'your departure airport' : 'your destination airport'} from the list.`); return }
    setBusy(true); setErr('')
    try { await createTrip({ ...f, origin: `${from.city || from.name} (${from.code})`, city: to.city || to.name, country: to.country, origin_code: from.code, dest_code: to.code }, { kickoff: true }) } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  return (
    <form className="trip-start" onSubmit={go}>
      <PlaceInput placeholder="From: city or airport (JFK)" value={f.origin} onChange={(v) => setF((x) => ({ ...x, origin: v }))} picked={from} onPick={setFrom} />
      <PlaceInput placeholder="To: city or airport" value={f.city} onChange={(v) => setF((x) => ({ ...x, city: v }))} picked={to} onPick={setTo} />
      <DateInput placeholder="Leave MM/DD/YYYY" min={today()} onChange={(v) => setF((x) => ({ ...x, start: v }))} />
      <DateInput placeholder="Return MM/DD/YYYY" min={f.start || today()} onChange={(v) => setF((x) => ({ ...x, end: v }))} />
      <button className="btn btn-accent wide" disabled={busy}>{busy ? 'Starting…' : 'Start talking to Otto →'}</button>
      {err && <p className="wide err">{err}</p>}
    </form>
  )
}

// Everything's chosen: a quick summary, the PDF, and the way into the trip page.
function TripReady({ itin, goTrip }) {
  const t = itin.trip || {}
  const stops = itin.days.flatMap((d) => d.items).filter((i) => i.item_type !== 'flight' && i.item_type !== 'hotel')
  const money = (n) => `$${Math.round(n || 0).toLocaleString()}`
  const fmt = (iso) => (iso ? new Date(String(iso).slice(0, 10) + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '')
  return (
    <div className="ready-row"><div className="ready">
      <span className="ready-tag">✓ Your trip is ready</span>
      <h3>{t.city}, {fmt(t.start_date)} – {fmt(t.end_date)}</h3>
      <ul>
        <li><b>{itin.days.length}</b> days · <b>{stops.length}</b> stops</li>
        {itin.flight_picks?.there && <li>✈ {itin.flight_picks.there.airline} there{itin.flight_picks.back ? `, ${itin.flight_picks.back.airline} back` : ''}</li>}
        {itin.stay && <li>🛏 {itin.stay.name}</li>}
        {itin.budget ? <li>💵 {money(itin.spent)} planned · <b>{money(itin.remaining)}</b> left of {money(itin.budget)}</li> : null}
      </ul>
      {goTrip && <button className="btn btn-accent ready-see" onClick={goTrip}>See your trip →</button>}
      <div className="ready-actions">
        <a className="btn btn-ghost" href={`/agent/trips/${t.trip_id}/pdf`} download>📄 Download PDF</a>
      </div>
      <p>Your trip page has each day's plan and a checklist to tick off as you go.</p>
    </div></div>
  )
}

function TripCards({ itin, goTrip }) {
  const { setChat } = useTrip()
  const d = useDecide((text) => setChat((c) => [...c, { role: 'otto', text }]))
  const plan = (i) => i.item_type !== 'flight' && i.item_type !== 'hotel' // the stay lives in 'Your trip so far'
  if (itin?.confirmed) return <TripReady itin={itin} goTrip={goTrip} />
  const days = visibleDays((itin?.days || []).filter((d) => d.items.some(plan)), itin?.shown_through)
  if (!days.length) return null
  return (
    <div className="chat-trip">
      <div className="chat-trip-actions">
        {goTrip && <button className="btn btn-dark sm" onClick={goTrip}>Open full trip: map, budget →</button>}
        <Share trip={itin.trip} />
      </div>
      {days.map((day) => (
        <div key={day.day_number}>
          <h4>Day {day.day_number} · ${Number(day.spent).toFixed(0)}</h4>
          <div className="chat-trip-row">
            {day.items.filter(plan).map((i) => <ItemCard key={i.item_id} item={i} onDecide={d.decide} deciding={d.deciding === i.item_id} />)}
          </div>
          <DayDone itin={itin} day={day} d={d} />
        </div>
      ))}
    </div>
  )
}

// Flight picks carry an option code (F5, R2) so Otto knows exactly which one; people don't need to see it.
const clean = (t) => String(t || '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^\s*[*-]\s+/gm, '• ').replace(/\*/g, '').replace(/\s*\((?:option\s+)?[FR]\d+\)/gi, '').replace(/\b(?:option\s+)[FR]\d+\b/gi, 'that one')

// Pinned at the top of the chat: what's been picked so far (flight there, flight back, stay).
function TripSoFar({ itin }) {
  const picks = itin?.flight_picks
  // Starts minimized so the chat has room; the choice is remembered.
  const [small, setSmall] = useState(() => { try { return localStorage.getItem('otto.sofar') !== 'open' } catch { return true } })
  const toggle = () => setSmall((v) => { try { localStorage.setItem('otto.sofar', v ? 'open' : 'small') } catch { /* private mode */ } return !v })
  if (!picks?.there) return null
  const money = (n) => `$${Math.round(n || 0).toLocaleString()}`
  if (small) {
    return (
      <div className="sofar small">
        <span className="sofar-label">Your trip so far</span>
        <span className="sofar-line">✈ {picks.there.airline} there{picks.back ? ` · ${picks.back.airline} back` : ''}{itin.stay ? ` · 🛏 ${itin.stay.name}` : ''}</span>
        <button className="sofar-toggle" onClick={toggle}>Show ▾</button>
      </div>
    )
  }
  return (
    <div className="sofar">
      <div className="sofar-head">
        <span className="sofar-label">Your trip so far</span>
        <button className="sofar-toggle" onClick={toggle}>Hide ▴</button>
      </div>
      <div className="sofar-row">
        <article className="pick">
          <span className="pick-tag">✈ There · {picks.there.airline}</span>
          <FlightTicket f={{ ...picks.there, leg: 'out' }} />
        </article>
        {picks.back ? (
          <article className="pick">
            <span className="pick-tag">✈ Back · {picks.back.airline} · {money(picks.back.price)} round trip</span>
            <FlightTicket f={picks.back} />
          </article>
        ) : <article className="pick empty">Flight back: pick one below</article>}
        {picks.booked && (itin.stay ? (
          <article className="pick stay">
            <span className="pick-tag">🛏 Stay · {money(itin.stay.cost)}</span>
            <b>{itin.stay.name}</b>
            {itin.stay.link && <a href={itin.stay.link} target="_blank" rel="noreferrer">Open listing ↗</a>}
          </article>
        ) : <article className="pick empty">Place to stay: choose below</article>)}
      </div>
    </div>
  )
}

// After the flights: the app asks hotel or Airbnb/BnB (Otto doesn't), then lists real places.
function StayChooser({ onChoose, busy }) {
  return (
    <div className="msg otto stay-ask">
      <div className="avatar">✈</div>
      <div className="bubble">
        <p>Flights are set! Where would you like to stay?</p>
        <div className="stay-ask-btns">
          <button className="btn btn-dark" disabled={busy} onClick={() => onChoose('hotel')}>🏨 Hotel</button>
          <button className="btn btn-accent" disabled={busy} onClick={() => onChoose('bnb')}>🏡 Airbnb / BnB</button>
        </div>
        {busy && <small>Finding places for your dates…</small>}
      </div>
    </div>
  )
}

function Chat({ goPlan, goTrip, place, onClose }) {
  const { trip, itin, setItin, setChat, chat: msgs, ask, thinking: busy, user } = useTrip()
  const [picking, setPicking] = useState(false)
  const [input, setInput] = useState('')
  const endRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs.length, busy, itin])

  async function send(text) {
    const t = text.trim()
    if (!t || busy || !trip) return
    setInput('')
    await ask(t)
  }

  // Flight cards book straight through the API (no guessing by the AI), then Otto is told once both are set.
  async function pickFlight(o, byOtto = false) {
    if (picking || !trip) return
    setPicking(true)
    const back = itin?.pending?.leg === 'back'
    const label = `${o.flight.airline} ${back ? 'back' : 'there'}`
    setChat((c) => [...c, { role: 'user', text: byOtto ? `You pick my flight ${back ? 'back' : 'there'}.` : `I'll take the ${label}.` }])
    try {
      const r = await api(`/agent/trips/${trip.trip_id}/flights/select`, { option_id: o.id })
      // One click books the round trip: Otto picks the best-value flight back (cheapest, fewer stops) right away.
      const best = !r.flight && [...(r.return_options || [])].sort((a, b) => (a.price + 60 * (a.stops || 0)) - (b.price + 60 * (b.stops || 0)))[0]
      if (best) await api(`/agent/trips/${trip.trip_id}/flights/select`, { option_id: best.option_id })
      setItin(await api(`/agent/trips/${trip.trip_id}/itinerary`))
      if (best) setChat((c) => [...c, { role: 'otto', text: `${byOtto ? `I picked ${o.flight.airline} there, the best value. ` : 'Nice pick! '}I booked ${best.airline} back for $${Math.round(best.price)} round trip, the best value. Tell me if you want a different flight back.` }])
      else if (!r.flight) setChat((c) => [...c, { role: 'otto', text: 'Now choose your flight back.' }])
    } catch (e) {
      setChat((c) => [...c, { role: 'otto', text: `That didn't go through: ${e.message}` }])
    }
    setPicking(false)
  }

  async function chooseStayKind(kind) {
    setPicking(true)
    setChat((c) => [...c, { role: 'user', text: kind === 'bnb' ? 'An Airbnb / BnB, please.' : 'A hotel, please.' }])
    try {
      const r = await api(`/agent/trips/${trip.trip_id}/stays/search`, { kind })
      setItin(await api(`/agent/trips/${trip.trip_id}/itinerary`))
      if (!r.found) await ask(`I'd like ${kind === 'bnb' ? 'an Airbnb-style rental' : 'a hotel'}. Live listings didn't come up, so suggest some places to stay.`)
    } catch (e) {
      setChat((c) => [...c, { role: 'otto', text: `Couldn't search places to stay: ${e.message}` }])
    }
    setPicking(false)
  }

  async function pickStay(o) {
    if (picking) return
    setPicking(true)
    try {
      await api(`/agent/trips/${trip.trip_id}/stays/select`, { option_id: o.id })
      setItin(await api(`/agent/trips/${trip.trip_id}/itinerary`))
      setChat((c) => [...c, { role: 'otto', text: `${o.name} is booked! Now pick the things you want to do and I'll build your days around them.` }])
    } catch (e) {
      setChat((c) => [...c, { role: 'otto', text: `That didn't go through: ${e.message}` }])
    }
    setPicking(false)
  }

  const askStay = itin?.flight_picks?.booked && !itin?.stay && !itin?.pending && !busy
  const planned = (itin?.days || []).some((d) => d.items.some((i) => i.item_type === 'activity' || i.item_type === 'restaurant'))
  const showIdeas = itin?.stay && !planned && !itin?.pending && trip

  return (
    <div className="chat-shell">
      <aside className="side">
        <button className="new" onClick={goPlan}>＋ New trip</button>
        {user ? <>
          <p className="side-label">Your trips</p>
          <TripList compact empty="None yet" />
        </> : <>
          <p className="side-label">Current trip</p>
          {trip
            ? <button className="side-item on">{trip.city} · {trip.start} → {trip.end}</button>
            : <p className="side-label">None yet</p>}
        </>}
        <div className="side-foot">Otto plans around money <em>and</em> energy.</div>
      </aside>

      <section className="convo">
        <TripSoFar itin={itin} />
        {onClose && <button className="close" onClick={onClose} aria-label="Close">✕</button>}
        <div className="stream">
          {msgs.length === 0 && !(trip && busy) ? (
            <div className="empty">
              <div className="otto-badge">✈</div>
              <h2>{trip ? `Ask anything about ${trip.city}` : place ? `${place.city}. Nice pick.` : 'Where are we going?'}</h2>
              {!trip && <TripStart place={place} />}
              {trip && <div className="starters">
                {starters.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
              </div>}
            </div>
          ) : (
            msgs.map((m, i) => (
              <div key={i} className={'msg ' + m.role}>
                {m.role === 'otto' && <div className="avatar">✈</div>}
                <div className="bubble">{clean(m.text)}</div>
              </div>
            ))
          )}
          <TripCards itin={itin} goTrip={goTrip} />
          {askStay && <StayChooser onChoose={chooseStayKind} busy={picking} />}
          {showIdeas && <Ideas trip={trip} days={itin.days.length} setBusy={setPicking}
            onBuilt={(r) => { setItin(r.itinerary); setChat((c) => [...c, { role: 'otto', text: r.reply }]) }} />}
          {!busy && <Listings pending={itin?.pending} onPick={send} onPickFlight={pickFlight} onPickStay={pickStay} disabled={busy || picking} />}
          {busy && <div className="msg otto"><div className="avatar">✈</div><div className="bubble typing"><i /><i /><i /></div></div>}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input) }}>
          <textarea
            rows={1}
            placeholder={trip ? "Message Otto…" : "Plan a trip first"}
            disabled={!trip}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
          />
          <button type="submit" disabled={!input.trim() || busy || !trip} aria-label="Send">↑</button>
        </form>
        <p className="hint">Otto can make mistakes. Double-check prices before booking.</p>
      </section>
    </div>
  )
}

export default Chat
