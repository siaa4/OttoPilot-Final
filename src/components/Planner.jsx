import { useEffect, useRef, useState } from 'react'
import { api, useTrip } from '../trip'
import ItemCard from './ItemCard'
import PlaceInput from './PlaceInput'
import DateInput from './DateInput'
import { loadAirports, searchAirports } from '../airports'
const today = () => new Date().toISOString().slice(0, 10)
import './Planner.css'

const money = (n) => `$${Number(n || 0).toFixed(0)}`
const INTERESTS = ['Food & drink', 'History', 'Art & museums', 'Nature', 'Beaches', 'Nightlife', 'Shopping', 'Hidden gems']
const ACTIVITIES = ['Walking tours', 'Museums', 'Hikes & outdoors', 'Live music', 'Water & boats', 'Shows & theater', 'Day trips', 'Spa & slow days']
const FOODS = ['Local classics', 'Street food', 'Seafood', 'Cafés & brunch', 'Fine dining', 'Desserts', 'Vegetarian', 'Vegan', 'Halal', 'Gluten-free']

// Everything the traveler told us, in one labeled line Otto reads as the trip's vibe.
function prefsText({ likes, acts, foods, notes }) {
  return [
    likes.length && `Into: ${likes.join(', ')}`,
    acts.length && `Activities they like: ${acts.join(', ')}`,
    foods.length && `Food they like: ${foods.join(', ')}`,
    notes.trim() && `Notes: ${notes.trim()}`,
  ].filter(Boolean).join(' | ')
}

function Chips({ label, options, value, onChange }) {
  return (
    <div className="pl-likes" role="group" aria-label={label}>
      <span>{label}</span>
      {options.map((x) => (
        <button key={x} type="button" className={value.includes(x) ? 'on' : ''} aria-pressed={value.includes(x)}
          onClick={() => onChange(value.includes(x) ? value.filter((y) => y !== x) : [...value, x])}>{x}</button>
      ))}
    </div>
  )
}
const PACES = [
  { id: 'chill', label: 'Chill', note: 'Slow mornings, one big thing a day' },
  { id: 'balanced', label: 'Balanced', note: 'A bit of everything' },
  { id: 'packed', label: 'Packed', note: 'See it all, sleep on the plane' },
]

function Planner({ goChat, goTrip, place }) {
  const { trip, itin, setItin, createTrip, setChat } = useTrip()
  const [form, setForm] = useState({
    origin: '', city: '', start: '', end: '', budget: '',
  })
  const [likes, setLikes] = useState([]) // interests, activities, food and notes → the trip's vibe
  const [acts, setActs] = useState([])
  const [foods, setFoods] = useState([])
  const [notes, setNotes] = useState('')
  const [flights, setFlights] = useState([])
  const [picked, setPicked] = useState(null)
  const [pace, setPace] = useState('balanced')
  const [steps, setSteps] = useState([])
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)
  const lastStep = useRef(0)

  // Coming from a globe pin: start with that city already filled in.
  useEffect(() => {
    if (!place) return
    loadAirports().then(() => {
      const a = searchAirports(place.city, 1)[0]
      if (a) { setTo(a); setForm((x) => ({ ...x, city: `${a.city || a.name} (${a.code})` })) }
    })
  }, [place])

  async function pollSteps(tid = trip?.trip_id) {
    if (!tid) return
    try {
      const s = await api(`/agent/trips/${tid}/steps?after=${lastStep.current}`)
      if (s.length) {
        lastStep.current = s[s.length - 1].step_number
        setSteps((p) => [...p, ...s])
      }
    } catch { /* best effort */ }
  }

  useEffect(() => {
    if (!busy || !trip) return
    const t = setInterval(() => pollSteps(), 800)
    return () => clearInterval(t)
  }, [busy, trip])

  async function run(label, fn) {
    setErr(''); setBusy(label)
    try { await fn() } catch (e) { setErr(e.message) }
    setBusy(''); pollSteps()
  }

  const start = (e) => {
    e.preventDefault()
    if (from && to && (!form.start || !form.end)) { setErr('Add your travel dates.'); return }
    if (!from || !to) { setErr(`Pick ${!from ? 'your departure airport' : 'your destination airport'} from the list.`); return }
    run('flights', async () => {
      const t = await createTrip({ ...form, origin: `${from.city || from.name} (${from.code})`, city: to.city || to.name, country: to.country, budget: Number(form.budget), vibe: prefsText({ likes, acts, foods, notes }) })
      setSteps([]); setPicked(null); lastStep.current = 0
      const f = await api(`/agent/trips/${t.trip_id}/flights/search`, {})
      setFlights(f.options || [])
    })
  }

  const pick = (o) => run('select', async () => {
    await api(`/agent/trips/${trip.trip_id}/flights/select`, { option_id: o.option_id })
    setPicked(o.option_id)
    setItin(await api(`/agent/trips/${trip.trip_id}/itinerary`))
  })

  const plan = () => run('plan', async () => {
    const r = await api(`/agent/trips/${trip.trip_id}/plan`, { pace })
    setChat((c) => [...c, { role: 'otto', text: r.reply }])
    setItin(r.itinerary)
  })

  const replan = (day, request) => run(`day${day}`, async () => {
    const req = request || 'make it less demanding'
    setChat((c) => [...c, { role: 'user', text: `Day ${day}: ${req}` }])
    const r = await api(`/agent/trips/${trip.trip_id}/days/${day}/replan`, { request: req })
    setChat((c) => [...c, { role: 'otto', text: r.reply }])
    setItin(r.itinerary)
  })

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })
  const planned = itin?.days?.some((d) => d.items.some((i) => i.item_type !== 'flight'))

  return (
    <main className="planner">
      <section className="pl-brief">
        <span className="pill">Plan a trip</span>
        <h1>Where to, and how much <em>energy</em> do you have?</h1>
        <form className="pl-form" onSubmit={start}>
          <label className="pl-field">
            <span>From</span>
            <PlaceInput placeholder="City or airport (JFK)" value={form.origin} onChange={(v) => setForm((x) => ({ ...x, origin: v }))} picked={from} onPick={setFrom} />
          </label>
          <label className="pl-field">
            <span>To</span>
            <PlaceInput placeholder="City or airport" value={form.city} onChange={(v) => setForm((x) => ({ ...x, city: v }))} picked={to} onPick={setTo} />
          </label>
          <label className="pl-field"><span>Leave</span>
            <DateInput min={today()} onChange={(v) => setForm((x) => ({ ...x, start: v }))} /></label>
          <label className="pl-field"><span>Return</span>
            <DateInput min={form.start || today()} onChange={(v) => setForm((x) => ({ ...x, end: v }))} /></label>
          <Field label="Budget ($)" type="number" min="1" placeholder="Total" value={form.budget} onChange={set('budget')} />
          <button className="btn btn-accent" disabled={!!busy}>
            {busy === 'flights' ? 'Searching…' : trip ? 'Start over →' : 'Find flights →'}
          </button>
        </form>
        <Chips label="What are you into?" options={INTERESTS} value={likes} onChange={setLikes} />
        <Chips label="Activities you like" options={ACTIVITIES} value={acts} onChange={setActs} />
        <Chips label="Food you like" options={FOODS} value={foods} onChange={setFoods} />
        <input className="pl-notes" placeholder="Anything else Otto should know? Allergies, must-sees, slow mornings…"
          value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
        {err && <p className="pl-err">{err}</p>}
      </section>

      {trip && (
        <div className="pl-board">
          <div>
            <Step n="01" title="Pick a flight" sub="Landing time shapes Day 1 and your last day.">
              <div className="pl-flights">
                {flights.map((o) => (
                  <button key={o.option_id} className={'pl-flight' + (picked === o.option_id ? ' on' : '')}
                    onClick={() => pick(o)} disabled={!!busy}>
                    <span className="pl-price">{money(o.price)}</span>
                    <b>{o.airline}</b>
                    <span className="pl-meta">{o.stops ? `${o.stops} stop` : 'Direct'} · lands {String(o.arrival_time).replace('T', ' ')}</span>
                    <span className="pl-tags">
                      <i>Day 1: {o.trip_shape?.first_day}</i>
                      <i>Last: {o.trip_shape?.last_day}</i>
                    </span>
                  </button>
                ))}
              </div>
            </Step>

            {picked && (
              <Step n="02" title="Set the pace" sub="Every day gets an energy cap, not just a cost.">
                <div className="pl-paces">
                  {PACES.map((p) => (
                    <button key={p.id} className={'pl-pace' + (pace === p.id ? ' on' : '')} onClick={() => setPace(p.id)}>
                      <b>{p.label}</b><span>{p.note}</span>
                    </button>
                  ))}
                </div>
                <button className="btn btn-dark pl-wide" onClick={plan} disabled={!!busy}>
                  {busy === 'plan' ? 'Otto is planning…' : planned ? 'Re-plan whole trip' : 'Build my itinerary →'}
                </button>
              </Step>
            )}

            {itin && (
              <Step n="03" title="Your trip" sub="Re-plan any single day. The others stay put.">
                <Budget it={itin} />
                <div className="pl-days">
                  {itin.days.map((d) => (
                    <Day key={d.day_number} d={d} busy={busy === `day${d.day_number}`} disabled={!!busy} onReplan={replan} />
                  ))}
                </div>
              </Step>
            )}
          </div>

          <aside className="pl-rail">
            <div className="pl-panel">
              <h3><span className="pl-dot" /> Otto's thinking</h3>
              {steps.length === 0 && <p className="pl-muted">Steps show up here while Otto works.</p>}
              <div className="pl-steps">
                {steps.map((s) => (
                  <div className="pl-step" key={s.step_number}><b>{s.label}</b><span>{s.detail}</span></div>
                ))}
              </div>
            </div>
            <button className="btn btn-ghost pl-wide" onClick={goChat}>Ask Otto about this trip →</button>
            {itin && <button className="btn btn-dark pl-wide" onClick={goTrip}>Open trip: map, budget, PDF →</button>}
          </aside>
        </div>
      )}
    </main>
  )
}

function Field({ label, ...props }) {
  return (
    <label className="pl-field">
      <span>{label}</span>
      <input {...props} required />
    </label>
  )
}

function Step({ n, title, sub, children }) {
  return (
    <section className="pl-section">
      <div className="pl-head">
        <span className="num">{n}</span>
        <div><h2>{title}</h2><p>{sub}</p></div>
      </div>
      {children}
    </section>
  )
}

function Budget({ it }) {
  const pct = Math.min(100, (it.spent / it.budget) * 100 || 0)
  return (
    <div className="pl-budget">
      <div><span className="pl-muted">Left to spend</span><div className="pl-big">{money(it.remaining)}</div></div>
      <div className="pl-budget-bar">
        <div className="pl-bar"><i style={{ width: `${pct}%` }} /></div>
        <span>{money(it.spent)} of {money(it.budget)}</span>
        <span className="pl-muted">{Object.entries(it.by_type || {}).map(([k, v]) => `${k} ${money(v)}`).join(' · ')}</span>
      </div>
    </div>
  )
}

function Day({ d, busy, disabled, onReplan }) {
  const [req, setReq] = useState('')
  const cells = Math.max(d.energy_cap, d.energy)
  return (
    <article className={'pl-day ' + d.feel}>
      <header>
        <b>Day {d.day_number}</b>
        <span className={'pl-feel ' + d.feel}>{d.feel}</span>
        <span className="pl-muted">{money(d.spent)}</span>
      </header>
      <div className="pl-energy" title={`Energy ${d.energy}/${d.energy_cap}`}>
        {Array.from({ length: cells }, (_, i) => (
          <i key={i} className={i < d.energy ? (i >= d.energy_cap ? 'over' : 'on') : ''} />
        ))}
        <span className="pl-muted">{d.energy}/{d.energy_cap} energy</span>
      </div>
      <div className="pl-items">
        {d.items.length === 0 && <p className="pl-muted">Nothing planned. Rest day.</p>}
        {d.items.map((i, k) => <ItemCard key={i.item_id || k} item={i} />)}
      </div>
      <form className="pl-replan" onSubmit={(e) => { e.preventDefault(); onReplan(d.day_number, req); setReq('') }}>
        <input value={req} onChange={(e) => setReq(e.target.value)} placeholder="Make this day chill…" />
        <button disabled={disabled}>{busy ? '…' : 'Re-plan'}</button>
      </form>
    </article>
  )
}

export default Planner
