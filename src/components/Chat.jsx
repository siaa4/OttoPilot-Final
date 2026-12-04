import { useEffect, useRef, useState } from 'react'
import { useTrip } from '../trip'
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
    origin: 'JFK', city: place?.city || '', country: place?.country || '',
    start: '2027-03-12', end: '2027-03-15', budget: 1500, vibe: '',
  })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  async function go(e) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await createTrip({ ...f, budget: Number(f.budget) }) } catch (x) { setErr(x.message) }
    setBusy(false)
  }
  return (
    <form className="trip-start" onSubmit={go}>
      <input placeholder="City" value={f.city} onChange={set('city')} required />
      <input placeholder="Country" value={f.country} onChange={set('country')} required />
      <input placeholder="From (airport)" value={f.origin} onChange={set('origin')} required />
      <input type="number" min="1" placeholder="Budget $" value={f.budget} onChange={set('budget')} required />
      <input type="date" value={f.start} onChange={set('start')} required />
      <input type="date" min={f.start} value={f.end} onChange={set('end')} required />
      <input className="wide" placeholder="Vibe (foodie, chill, outdoors…)" value={f.vibe} onChange={set('vibe')} />
      <button className="btn btn-accent wide" disabled={busy}>{busy ? 'Starting…' : 'Start talking to Otto →'}</button>
      {err && <p className="wide err">{err}</p>}
    </form>
  )
}

function Chat({ goPlan, place, onClose }) {
  const { trip, chat: msgs, ask } = useTrip()
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [msgs.length, busy])

  async function send(text) {
    const t = text.trim()
    if (!t || busy || !trip) return
    setInput('')
    setBusy(true)
    await ask(t)
    setBusy(false)
  }

  return (
    <div className="chat-shell">
      <aside className="side">
        <button className="new" onClick={goPlan}>＋ New trip</button>
        <p className="side-label">Current trip</p>
        {trip
          ? <button className="side-item on">{trip.city} · {trip.start} → {trip.end}</button>
          : <p className="side-label">None yet</p>}
        <div className="side-foot">Otto plans around money <em>and</em> energy.</div>
      </aside>

      <section className="convo">
        {onClose && <button className="close" onClick={onClose} aria-label="Close">✕</button>}
        <div className="stream">
          {msgs.length === 0 ? (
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
                <div className="bubble">{m.text}</div>
              </div>
            ))
          )}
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
