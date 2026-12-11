import { useEffect, useMemo, useState } from 'react'
import Share from './Share'
import { api, useTrip } from '../trip'
import ItemCard, { DayDone, useDecide, visibleDays } from './ItemCard'
import TripMap from './TripMap'
import BudgetView from './BudgetView'
import './TripView.css'

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const fmtDate = (iso) => (iso ? new Date(iso + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '')
const WX = { clear: '☀️', 'mostly clear': '🌤', 'partly cloudy': '⛅', cloudy: '☁️', fog: '🌫', drizzle: '🌦', rain: '🌧',
  'heavy rain': '🌧', showers: '🌦', 'heavy showers': '🌧', snow: '🌨', 'heavy snow': '❄️', thunderstorm: '⛈' }
const TABS = [['itinerary', 'Itinerary'], ['map', 'Map'], ['budget', 'Budget']]

// Everything about one trip in one place: plan, map, money, and how Otto built it.
function TripView({ goChat, goPlan }) {
  const { trip, itin, setItin, setChat } = useTrip()
  const [tab, setTab] = useState('itinerary')
  const [busy, setBusy] = useState(0)
  const [err, setErr] = useState('')
  const decider = useDecide((text) => setChat((c) => [...c, { role: 'otto', text }]))

  useEffect(() => {
    if (trip) api(`/agent/trips/${trip.trip_id}/itinerary`).then(setItin).catch(() => {})
  }, [trip?.trip_id])

  const days = itin?.days || []
  const flight = useMemo(() => days.flatMap((d) => d.items).find((i) => i.item_type === 'flight'), [days])
  const hotel = useMemo(() => days.flatMap((d) => d.items).find((i) => i.item_type === 'hotel'), [days])

  const planned = days.some((d) => d.items.some((i) => i.item_type !== 'flight' && i.item_type !== 'hotel'))
  if (!trip || !planned) {
    return (
      <main className="tv-empty">
        <h1>{trip ? `${trip.city} is still being planned` : 'No trip yet'}</h1>
        <p>{trip
          ? "Answer Otto's questions and pick your flight and stay. Your map, budget and day-by-day plan show up here once it's ready."
          : "Tell Otto where you're going. It asks a few questions, lets you pick flights and stays, then builds the whole trip here."}</p>
        <button className="btn btn-accent" onClick={goChat}>{trip ? 'Continue with Otto →' : 'Talk to Otto →'}</button>
      </main>
    )
  }

  async function replan(day, request) {
    setBusy(day); setErr('')
    setChat((c) => [...c, { role: 'user', text: `Day ${day}: ${request}` }])
    try {
      const r = await api(`/agent/trips/${trip.trip_id}/days/${day}/replan`, { request })
      setChat((c) => [...c, { role: 'otto', text: r.reply }])
      setItin(r.itinerary)
    } catch (e) { setErr(e.message) }
    setBusy(0)
  }

  const pct = itin && itin.budget ? Math.min(100, (itin.spent / itin.budget) * 100) : 0

  return (
    <main className="tv">
      <header className="tv-head">
        <div className="tv-title">
          <span className="pill">{trip.origin} → {trip.city}</span>
          <h1>{trip.city}{trip.country && trip.country !== trip.city ? <em>, {trip.country}</em> : null}</h1>
          <p>{fmtDate(trip.start)} – {fmtDate(trip.end)} · {days.length} day{days.length === 1 ? '' : 's'}
            {flight && <> · ✈ {flight.item_name.replace(/\s*\((round trip|outbound|there)\)/, '')} and back</>}
            {hotel && <> · 🛏 {hotel.item_name}</>}
            {trip.vibe && <> · {trip.vibe.includes(':') ? trip.vibe.split(' | ').join(' · ') : `Into ${trip.vibe.toLowerCase()}`}</>}</p>
        </div>
        <div className="tv-money">
          <div className="tv-ring" style={{ '--p': pct }}><span>{Math.round(pct)}%</span></div>
          <div>
            <b>{itin?.budget ? money(itin.remaining) : '—'}</b>
            <span>{itin?.budget ? `left of ${money(itin.budget)}` : 'Budget not set yet'}</span>
          </div>
        </div>
        <div className="tv-actions no-print">
          <button className="btn btn-ghost sm" onClick={goChat}>Ask Otto</button>
          <Share trip={trip} />
        </div>
      </header>

      {days.some((d) => d.weather) && (
        <div className="tv-wx">
          {days.map((d) => d.weather && (
            <div key={d.day_number} className={'tv-wx-day' + (d.weather.wet ? ' wet' : '')}>
              <span>Day {d.day_number}</span>
              <b>{WX[d.weather.summary] || '🌡'} {Math.round(d.weather.high_c)}°</b>
              <small>{d.weather.summary}</small>
            </div>
          ))}
          <p className="tv-wx-note">{days[0]?.weather?.source === 'typical' ? 'Typical weather for these dates' : 'Forecast'}</p>
        </div>
      )}

      <nav className="tv-tabs no-print">
        {TABS.map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>{label}</button>
        ))}
      </nav>
      {err && <p className="tv-err">{err}</p>}

      {!days.some((d) => d.items.some((i) => i.item_type !== 'flight')) ? (
        <div className="tv-blank">
          <p>Otto hasn't filled in the days yet.</p>
          <button className="btn btn-accent" onClick={goChat}>Finish planning with Otto →</button>
          <button className="btn btn-ghost" onClick={goPlan}>Pick flights step by step</button>
        </div>
      ) : (
        <>
          <section className={'tv-panel print-show' + (tab === 'itinerary' ? '' : ' hide')}>
            {visibleDays(days, itin?.shown_through).map((d) => <DayBlock key={d.day_number} d={d} itin={itin} busy={busy === d.day_number} disabled={!!busy} onReplan={replan} decider={decider} />)}
          </section>
          {tab === 'map' && <section className="tv-panel"><TripMap itin={itin} /></section>}
          {tab === 'budget' && <section className="tv-panel"><BudgetView itin={itin} /></section>}
        </>
      )}
    </main>
  )
}

function DayBlock({ d, itin, busy, disabled, onReplan, decider }) {
  const [req, setReq] = useState('')
  const items = d.items.filter((i) => i.item_type !== 'flight' && i.item_type !== 'hotel') // stay shown up top
  return (
    <article className="tv-day">
      <aside>
        <span className="tv-day-n">Day {d.day_number}</span>
        <span className={'pl-feel ' + d.feel}>{d.feel}</span>
        <div className="tv-energy">
          {Array.from({ length: Math.max(d.energy_cap, d.energy) }, (_, k) => (
            <i key={k} className={k < d.energy ? (k >= d.energy_cap ? 'over' : 'on') : ''} />
          ))}
        </div>
        <small>{d.energy}/{d.energy_cap} energy · {money(d.spent)}</small>
        {d.weather && <small>{WX[d.weather.summary]} {d.weather.summary}, {Math.round(d.weather.high_c)}°C</small>}
        {d.items.filter((i) => i.item_type === 'flight').map((f) => (
          <small key={f.item_id}>✈ {f.item_name}{f.departure_time ? ` · ${new Date(f.departure_time).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` : ''}</small>
        ))}
      </aside>
      <div>
        <div className="tv-items">
          {items.length ? items.map((i) => <ItemCard key={i.item_id} item={i} onDecide={decider.decide} deciding={decider.deciding === i.item_id} />) : <p className="pl-muted">Rest day. Nothing planned.</p>}
        </div>
        <DayDone itin={itin} day={d} d={decider} />
        {itin?.confirmed && <Checklist d={d} />}
        <form className="pl-replan no-print" onSubmit={(e) => { e.preventDefault(); onReplan(d.day_number, req || 'make it less demanding'); setReq('') }}>
          <input value={req} onChange={(e) => setReq(e.target.value)} placeholder={`Change Day ${d.day_number}… e.g. "it's raining" or "make it chill"`} />
          <button disabled={disabled}>{busy ? 'Otto is re-planning…' : 'Re-plan'}</button>
        </form>
      </div>
    </article>
  )
}

// To-do for the day: fly, check in, go to each stop. Ticks are saved on the trip.
function Checklist({ d }) {
  const { trip, setItin } = useTrip()
  const label = (i) => i.item_type === 'flight' ? `✈ Take your flight ${i.item_name}`
    : i.item_type === 'hotel' ? `🛏 Check in at ${i.item_name}`
    : `${i.item_type === 'restaurant' ? '🍽' : '📍'} ${i.item_name}${i.time_of_day ? ` · ${i.time_of_day}` : ''}`
  const rows = d.items
  const done = rows.filter((i) => i.done).length
  async function tick(i) {
    const next = !i.done
    setItin((it) => ({ ...it, days: it.days.map((x) => ({ ...x, items: x.items.map((y) => y.item_id === i.item_id ? { ...y, done: next } : y) })) }))
    try { await api(`/agent/trips/${trip.trip_id}/items/${i.item_id}/done`, { done: next }) } catch {
      setItin((it) => ({ ...it, days: it.days.map((x) => ({ ...x, items: x.items.map((y) => y.item_id === i.item_id ? { ...y, done: !next } : y) })) }))
    }
  }
  if (!rows.length) return null
  return (
    <div className="tv-check no-print">
      <h5>Day {d.day_number} checklist <span>{done} of {rows.length} done</span></h5>
      {rows.map((i) => (
        <label key={i.item_id} className={i.done ? 'on' : ''}>
          <input type="checkbox" checked={!!i.done} onChange={() => tick(i)} />
          <span>{label(i)}</span>
        </label>
      ))}
    </div>
  )
}

export default TripView
