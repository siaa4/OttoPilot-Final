import { useState } from 'react'
import { api, useTrip } from '../trip'
import PlaceDetail from './PlaceDetail'
import './ItemCard.css'

const money = (n) => `$${Number(n || 0).toFixed(0)}`
const ICON = { hotel: '🛏', restaurant: '🍽', activity: '📍', flight: '✈' }

// $ to $$$$ for how pricey a pick is for its kind (per the plan's "value indicators").
const BANDS = { restaurant: [20, 50, 100], activity: [15, 40, 90], hotel: [100, 200, 350] }
export function priceTier(item) {
  const b = BANDS[item.item_type]
  if (!b) return ''
  const c = Number(item.cost || 0)
  return '$'.repeat(1 + b.filter((x) => c >= x).length)
}

// One itinerary item: photo, name, when, and the price tiers Otto found (the picked tier is highlighted).
function ItemCard({ item, onDecide, deciding }) {
  const { trip } = useTrip()
  const [open, setOpen] = useState(false)
  const opts = item.price_options || []
  const tier = priceTier(item)
  const cheapest = opts.length > 1 && Math.round(item.cost) === Math.round(Math.min(...opts.map((o) => o.price)))
  return (
    <>
    {open && <PlaceDetail onClose={() => setOpen(false)} city={trip?.city || ''}
      place={{ ...item, name: item.item_name, area: item.address }} />}
    <article className={'item-card' + (item.item_type !== 'flight' ? ' clickable' : '') + (item.decision === 'accepted' ? ' accepted' : '')}
      onClick={item.item_type !== 'flight' ? () => setOpen(true) : undefined}
      role={item.item_type !== 'flight' ? 'button' : undefined} tabIndex={item.item_type !== 'flight' ? 0 : undefined}
      onKeyDown={item.item_type !== 'flight' ? (e) => e.key === 'Enter' && setOpen(true) : undefined}>
      <div className="item-photo" style={item.image ? { backgroundImage: `url("${item.image}")` } : undefined}>
        {!item.image && <span>{ICON[item.item_type] || '📍'}</span>}
        <em>{item.item_type === 'flight' ? 'flight' : item.time_of_day || item.item_type}</em>
      </div>
      <div className="item-body">
        <div className="item-top">
          <b>{item.item_name}</b>
          <span className="item-cost">{money(item.cost)}</span>
        </div>
        <div className="item-meta">
          {tier && <span className="item-tier" title="How pricey this is for its kind">{tier}<i>{'$'.repeat(4 - tier.length)}</i></span>}
          {cheapest && <span className="item-deal">Best price</span>}
        </div>
        {item.description && <p>{item.description}</p>}
        {opts.length > 0 && (
          <div className="item-tiers">
            {opts.map((o) => (
              <span key={o.label} className={Math.round(o.price) === Math.round(item.cost) ? 'on' : ''}>
                {o.label} <b>{money(o.price)}</b>
              </span>
            ))}
          </div>
        )}
        {onDecide && item.item_type !== 'flight' && item.item_type !== 'hotel' && (
          <div className="item-decide no-print" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
            {deciding ? <span className="item-swapping">Otto is finding something else…</span>
              : item.decision === 'accepted' ? (
                <><span className="item-kept">✓ Accepted</span>
                  <button type="button" className="decline" onClick={() => onDecide(item, 'decline')}>Swap it</button></>
              ) : (
                <><button type="button" className="accept" onClick={() => onDecide(item, 'accept')}>Accept</button>
                  <button type="button" className="decline" onClick={() => onDecide(item, 'decline')}>Decline</button></>
              )}
          </div>
        )}
      </div>
    </article>
    </>
  )
}

// Accept / decline for every stop, plus "I'm good with this itinerary". Shared by the chat and the trip page.
export function useDecide(onReply) {
  const { trip, setItin } = useTrip()
  const [deciding, setDeciding] = useState(null)
  const [err, setErr] = useState('')
  async function decide(item, decision) {
    setDeciding(item.item_id); setErr('')
    try {
      const r = await api(`/agent/trips/${trip.trip_id}/items/${item.item_id}/decide`, { decision })
      setItin(r.itinerary)
      if (r.reply && onReply) onReply(r.reply)
    } catch (e) { setErr(e.message) }
    setDeciding(null)
  }
  async function confirmDay(day) {
    setDeciding(`day${day}`); setErr('')
    try { setItin((await api(`/agent/trips/${trip.trip_id}/days/${day}/confirm`, {})).itinerary) } catch (e) { setErr(e.message) }
    setDeciding(null)
  }
  async function confirm() {
    setDeciding('all'); setErr('')
    try { setItin((await api(`/agent/trips/${trip.trip_id}/confirm`, {})).itinerary) } catch (e) { setErr(e.message) }
    setDeciding(null)
  }
  return { decide, confirm, confirmDay, deciding, err }
}

// Days unlock one at a time: Day N+1 shows once Day N is confirmed (the server tracks how far they've got).
export function visibleDays(days, shownThrough) {
  return days.filter((day) => day.day_number <= (shownThrough || 1))
}

// End of each day: "I'm good with Day N". The last day's button finishes the trip.
export function DayDone({ itin, day, d }) {
  const all = itin?.days || []
  const last = day.day_number === all[all.length - 1]?.day_number
  if (day.confirmed) {
    return last && itin.confirmed
      ? <div className="decide-bar done no-print"><p><b>✓ You're all set.</b><small>Every day is locked in. Decline a stop anytime to swap it.</small></p></div>
      : null
  }
  const stops = day.items.filter((i) => i.item_type !== 'flight' && i.item_type !== 'hotel')
  const kept = stops.filter((i) => i.decision === 'accepted').length
  return (
    <div className="decide-bar no-print">
      <p><b>{stops.length ? `${kept} of ${stops.length} stops accepted on Day ${day.day_number}` : `Day ${day.day_number} is a rest day`}</b>
        <small>{last ? 'This is the last day. Confirm it to finish your itinerary.' : `Day ${day.day_number + 1} shows up once you're happy with this one.`}</small></p>
      <button className="btn btn-accent sm" disabled={!!d.deciding} onClick={() => d.confirmDay(day.day_number)}>
        {d.deciding === `day${day.day_number}` ? 'Saving…' : last ? "I'm good with this itinerary" : `I'm good with Day ${day.day_number}`}</button>
      {d.err && <p className="err">{d.err}</p>}
    </div>
  )
}

export default ItemCard
