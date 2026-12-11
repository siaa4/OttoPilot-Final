import { useEffect, useRef, useState } from 'react'
import { api, useTrip } from '../trip'
import ItemCard from './ItemCard'
import Listings, { FlightTicket } from './Listings'
import TripList from './TripList'
import Ideas from './Ideas'
import Share from './Share'
import AgentBrain from './AgentBrain'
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

function TripCards({ itin, goTrip }) {
  const days = (itin?.days || []).filter((d) => d.items.some((i) => i.item_type !== 'flight'))
  if (!days.length) return null
  return (
    <div className="chat-trip">
      <div className="chat-trip-actions">
        {goTrip && <button className="btn btn-dark sm" onClick={goTrip}>Open full trip: map, budget →</button>}
        <Share trip={itin.trip} />
      </div>
      {days.map((d) => (
        <div key={d.day_number}>
          <h4>Day {d.day_number} · ${Number(d.spent).toFixed(0)}</h4>
          <div className="chat-trip-row">
            {d.items.filter((i) => i.item_type !== 'flight').map((i) => <ItemCard key={i.item_id} item={i} />)}
          </div>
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
  if (!picks?.there) return null
  const money = (n) => `$${Math.round(n || 0).toLocaleString()}`
  return (
    <div className="sofar">
      <span className="sofar-label">Your trip so far</span>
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

// Otto settings (gear at the top of the chat). Reasoning stays hidden unless the traveler wants to see it.
function OttoSettings() {
  const { showBrain, setShowBrain } = useTrip()
  const [open, setOpen] = useState(false)
  return (
    <div className="otto-set">
      <button className="otto-set-btn" onClick={() => setOpen(!open)} aria-expanded={open} title="Otto settings">⚙</button>
      {open && (
        <div className="otto-set-menu">
          <p className="otto-set-title">Otto settings</p>
          <label className="otto-set-row">
            <span><b>Show how Otto is thinking</b><small>See each step Otto takes: searches, budget checks, why it chose things.</small></span>
            <input type="checkbox" checked={showBrain} onChange={(e) => setShowBrain(e.target.checked)} />
          </label>
        </div>
      )}
    </div>
  )
}

function Chat({ goPlan, goTrip, place, onClose }) {
  const { trip, itin, setItin, setChat, chat: msgs, ask, thinking: busy, user, showBrain } = useTrip()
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
      setItin(await api(`/agent/trips/${trip.trip_id}/itinerary`))
      if (!r.flight) setChat((c) => [...c, { role: 'otto', text: `${byOtto ? `I picked ${o.flight.airline}, the best value. ` : 'Nice pick! '}Now choose your flight back.` }])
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
        <OttoSettings />
        <TripSoFar itin={itin} />
        {showBrain && trip && (
          <details className="brain-panel" open>
            <summary>🧠 How Otto is thinking</summary>
            <AgentBrain tripId={trip.trip_id} />
          </details>
        )}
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
