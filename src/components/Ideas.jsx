import { useEffect, useState } from 'react'
import { api } from '../trip'
import PlaceDetail from './PlaceDetail'
import './Ideas.css'

const money = (n) => (n ? `$${Math.round(n)}` : 'Free')

// Top ideas for the trip: browse, tap to select, then Otto builds the days around exactly those.
function Ideas({ trip, days, onBuilt, setBusy }) {
  const [ideas, setIdeas] = useState(null)
  const [picked, setPicked] = useState([])
  const [cat, setCat] = useState('All')
  const [err, setErr] = useState('')
  const [building, setBuilding] = useState(false)
  const [open, setOpen] = useState(null)

  const load = (refresh = false) => {
    setIdeas(null); setErr('')
    api(`/agent/trips/${trip.trip_id}/ideas`, { refresh }).then(setIdeas).catch((e) => setErr(e.message))
  }
  useEffect(() => { load() }, [trip.trip_id]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = (id) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
  const cats = ['All', ...new Set((ideas || []).map((i) => i.category))]
  const shown = (ideas || []).filter((i) => cat === 'All' || i.category === cat)
  const suggest = Math.max(days * 2, 3)

  async function build() {
    setBuilding(true); setBusy(true); setErr('')
    try { onBuilt(await api(`/agent/trips/${trip.trip_id}/ideas/plan`, { ids: picked })) } catch (e) { setErr(e.message) }
    setBuilding(false); setBusy(false)
  }

  return (
    <div className="ideas">
      <div className="ideas-head">
        <div>
          <h3>Top things to do in {trip.city}</h3>
          <p>Pick what sounds fun. About {suggest} works well for {days} day{days > 1 ? 's' : ''}; Otto fits them into your days and adds meals.</p>
        </div>
        {ideas && <button className="ideas-more" onClick={() => load(true)}>↻ New ideas</button>}
      </div>
      {!ideas && !err && <p className="ideas-loading">Finding the best ideas for you…</p>}
      {err && <p className="ideas-err">{err}</p>}
      {open && <PlaceDetail place={open} city={trip.city} onClose={() => setOpen(null)}
        picked={picked.includes(open.id)} onToggle={() => toggle(open.id)} />}
      {ideas && (
        <>
          <div className="ideas-cats">
            {cats.map((c) => <button key={c} className={c === cat ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}
          </div>
          <div className="ideas-grid">
            {shown.map((i) => (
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
          <div className="ideas-bar">
            <span>{picked.length} picked</span>
            <button className="btn btn-accent" disabled={!picked.length || building} onClick={build}>
              {building ? 'Otto is building your days…' : `Build my itinerary →`}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default Ideas
