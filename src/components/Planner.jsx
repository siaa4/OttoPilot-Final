import { useEffect, useState } from 'react'
import { useTrip } from '../trip'
import TripList from './TripList'
import PlaceInput from './PlaceInput'
import DateInput from './DateInput'
import { loadAirports, searchAirports } from '../airports'
const today = () => new Date().toISOString().slice(0, 10)
import './Planner.css'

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

// Plan: fill in the trip and what you like, then Otto takes it from there in the chat
// (flights, stay, days). Signed in, your earlier trip chats are listed below.
function Planner({ goChat, place }) {
  const { createTrip, user } = useTrip()
  const [form, setForm] = useState({ origin: '', city: '', start: '', end: '', budget: '' })
  const [likes, setLikes] = useState([]) // interests, activities, food and notes → the trip's vibe
  const [acts, setActs] = useState([])
  const [foods, setFoods] = useState([])
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)

  // Coming from a globe pin: start with that city already filled in.
  useEffect(() => {
    if (!place) return
    loadAirports().then(() => {
      const a = searchAirports(place.city, 1)[0]
      if (a) { setTo(a); setForm((x) => ({ ...x, city: `${a.city || a.name} (${a.code})` })) }
    })
  }, [place])

  async function start(e) {
    e.preventDefault()
    if (from && to && (!form.start || !form.end)) { setErr('Add your travel dates.'); return }
    if (!from || !to) { setErr(`Pick ${!from ? 'your departure airport' : 'your destination airport'} from the list.`); return }
    setErr(''); setBusy(true)
    try {
      await createTrip({
        ...form, origin: `${from.city || from.name} (${from.code})`, city: to.city || to.name, country: to.country,
        origin_code: from.code, dest_code: to.code,
        budget: Number(form.budget), vibe: prefsText({ likes, acts, foods, notes }),
      }, { kickoff: true })
      goChat()
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value })

  return (
    <main className="planner">
      <section className="pl-brief">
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
          <button className="btn btn-accent" disabled={busy}>
            {busy ? 'Opening Otto…' : 'Talk to Otto →'}
          </button>
        </form>
        <Chips label="What are you into?" options={INTERESTS} value={likes} onChange={setLikes} />
        <Chips label="Activities you like" options={ACTIVITIES} value={acts} onChange={setActs} />
        <Chips label="Food you like" options={FOODS} value={foods} onChange={setFoods} />
        <input className="pl-notes" placeholder="Anything else Otto should know? Allergies, must-sees, slow mornings…"
          value={notes} maxLength={300} onChange={(e) => setNotes(e.target.value)} />
        {err && <p className="pl-err">{err}</p>}
      </section>
      {user && (
        <section className="pl-chats">
          <h2>Your trips with Otto</h2>
          <TripList onOpen={goChat} empty="No trips yet. Fill in the form above and Otto starts a chat for it." />
        </section>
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

export default Planner
