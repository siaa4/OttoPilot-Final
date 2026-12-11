import { useEffect, useState } from 'react'
import { api } from '../trip'
import PlaceDetail from './PlaceDetail'
import './Ideas.css'

const money = (n) => (n ? `$${Math.round(n)}` : 'Free')

// Top ideas for the trip: browse, tap to select, then Otto builds the days around exactly those.
function Ideas({ trip, days, onBuilt, setBusy }) {
  const [ideas, setIdeas] = useState(null)
  const [picked, setPicked] = useState([])
  const [err, setErr] = useState('')
  const [building, setBuilding] = useState(false)
  const [open, setOpen] = useState(null)
  const [step, setStep] = useState(1) // days show one at a time: the next appears once this one is confirmed

  const load = (refresh = false) => {
    setIdeas(null); setErr(''); setStep(1)
    api(`/agent/trips/${trip.trip_id}/ideas`, { refresh }).then(setIdeas).catch((e) => setErr(e.message))
  }
  useEffect(() => { load() }, [trip.trip_id]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const dayNums = [...new Set((ideas || []).map((i) => i.day || 1))].sort((a, b) => a - b)
  const dayDate = (n) => new Date(new Date(trip.start + 'T00:00').getTime() + (n - 1) * 864e5)
    .toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })
  const pickedOn = (n) => (ideas || []).filter((i) => (i.day || 1) === n && picked.includes(i.id)).length

  async function build() {
    setBuilding(true); setBusy(true); setErr('')
    try { onBuilt(await api(`/agent/trips/${trip.trip_id}/ideas/plan`, { ids: picked })) } catch (e) { setErr(e.message) }
    setBuilding(false); setBusy(false)
  }

  return (
    <div className="ideas">
      <div className="ideas-head">
        <div>
          <h3>Plan your days in {trip.city}</h3>
          <p>Each day has its own options. Pick 1–3 per day that sound fun; Otto builds that day around them and adds meals.</p>
        </div>
        {ideas && <button className="ideas-more" onClick={() => load(true)}>↻ New ideas</button>}
      </div>
      {!ideas && !err && <p className="ideas-loading">Finding the best ideas for you…</p>}
      {err && <p className="ideas-err">{err}</p>}
      {open && <PlaceDetail place={open} city={trip.city} onClose={() => setOpen(null)}
        picked={picked.includes(open.id)} onToggle={() => toggle(open.id)} />}
      {ideas && (
        <>
          {dayNums.filter((n, k) => k < step).map((n, k) => (
            <section key={n} className="ideas-day">
              <h4>Day {n} <span>{dayDate(n)}</span>{n === 1 && <small>arrival day</small>}{n === days && n > 1 && <small>departure day</small>}
                <em className={pickedOn(n) ? 'on' : ''}>{pickedOn(n) ? `${pickedOn(n)} picked` : 'pick some'}</em>
                {k < step - 1 && <button className="ideas-edit" onClick={() => setStep(k + 1)}>Change</button>}</h4>
              <div className="ideas-grid">
                {k < step - 1 && !pickedOn(n) && <p className="ideas-none">Nothing picked: Otto keeps Day {n} light.</p>}
                {(ideas || []).filter((i) => (i.day || 1) === n && (k === step - 1 || picked.includes(i.id))).map((i) => (
                  <div key={i.id} role="button" tabIndex={0} className={'idea' + (picked.includes(i.id) ? ' on' : '')}
                    onClick={() => setOpen(i)} onKeyDown={(e) => e.key === 'Enter' && setOpen(i)}>
                    <div className="idea-photo" style={i.image ? { backgroundImage: `url("${i.image}")` } : undefined}>
                      <button className="idea-check" aria-pressed={picked.includes(i.id)} aria-label={picked.includes(i.id) ? 'Remove' : 'Pick'}
                        onClick={(e) => { e.stopPropagation(); toggle(i.id) }}>{picked.includes(i.id) ? '✓' : '+'}</button>
                      <em>{i.category}</em>
                    </div>
                    <div className="idea-body">
                      <b>{i.name}</b>
                      <p>{i.description}</p>
                      <small>{i.area} · {i.time_of_day} · ~{i.hours}h · {money(i.cost)}</small>
                      <span className="idea-more">Tap for details</span>
                    </div>
                  </div>
                ))}
              </div>
              {k === step - 1 && k < dayNums.length - 1 && (
                <div className="ideas-bar">
                  <span>{pickedOn(n) ? `${pickedOn(n)} picked for Day ${n}` : `Nothing picked for Day ${n}: Otto keeps it light`}</span>
                  <button className="btn btn-accent" onClick={() => setStep(step + 1)}>I'm good with Day {n} →</button>
                </div>
              )}
            </section>
          ))}
          {step >= dayNums.length && <div className="ideas-bar">
            <span>{picked.length} picked across {dayNums.filter((n) => pickedOn(n)).length} of {dayNums.length} days</span>
            <button className="btn btn-accent" disabled={!picked.length || building} onClick={build}>
              {building ? 'Otto is building your days…' : `Build my itinerary →`}
            </button>
          </div>}
        </>
      )}
    </div>
  )
}

export default Ideas
