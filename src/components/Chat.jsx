import { useEffect, useRef, useState } from 'react'
import { useTrip } from '../trip'
import ItemCard from './ItemCard'
import Listings from './Listings'
import TripList from './TripList'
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
        <a className="btn btn-accent sm" href={`/agent/trips/${itin.trip.trip_id}/pdf`} target="_blank" rel="noreferrer">Export PDF ↓</a>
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
const clean = (t) => String(t || '').replace(/\s*\((?:option\s+)?[FR]\d+\)/gi, '').replace(/\b(?:option\s+)[FR]\d+\b/gi, 'that one')

function Chat({ goPlan, goTrip, place, onClose }) {
  const { trip, itin, chat: msgs, ask, thinking: busy, user } = useTrip()
  const [input, setInput] = useState('')
  const endRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs.length, busy, itin])

  async function send(text) {
    const t = text.trim()
    if (!t || busy || !trip) return
    setInput('')
    await ask(t)
  }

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
          {!busy && <Listings pending={itin?.pending} onPick={send} disabled={busy} />}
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
