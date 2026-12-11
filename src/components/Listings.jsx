import { useState } from 'react'
import FlightDetail from './FlightDetail'
import './Listings.css'

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const ICON = { flight: '✈', hotel: '🛏', restaurant: '🍽', activity: '📍' }
const TITLE = { flight: 'Pick your flight', hotel: 'Pick where you stay', restaurant: 'Pick a place to eat', activity: 'Pick an activity' }

// Listings Otto wants the traveler to choose from (flights, hotels, …). Picking one tells Otto.
function Listings({ pending, onPick, disabled }) {
  const [open, setOpen] = useState(null)
  if (!pending?.options?.length) return null
  const back = pending.leg === 'back'
  const pickMsg = (o) => (pending.kind === 'flight'
    ? `I'll take the ${o.name} flight ${back ? 'back' : 'there'} (option ${o.id})${back ? `, ${money(o.price)} round trip` : ''}.`
    : `I'll take ${o.name} for ${money(o.price)}.`)
  const cheapest = Math.min(...pending.options.map((o) => o.price))
  return (
    <div className="listings">
      <h4>{pending.prompt || (pending.kind === 'flight' ? (back ? 'Pick your flight back' : 'Pick your flight there') : TITLE[pending.kind])}{pending.day_number ? ` · Day ${pending.day_number}` : ''}</h4>
      <div className="listings-row">
        {pending.options.map((o) => (
          <article key={o.id} className={'listing kind-' + pending.kind + (o.flight ? ' clickable' : '')}
            onClick={o.flight ? () => setOpen(o) : undefined}
            role={o.flight ? 'button' : undefined} tabIndex={o.flight ? 0 : undefined}
            onKeyDown={o.flight ? (e) => e.key === 'Enter' && setOpen(o) : undefined}>
            <div className="listing-photo" style={o.image ? { backgroundImage: `url("${o.image}")` } : undefined}>
              {!o.image && <span>{ICON[pending.kind]}</span>}
              {o.price === cheapest && pending.options.length > 1 && <em>Lowest price</em>}
            </div>
            <div className="listing-body">
              <b>{o.name}</b>
              {o.area && <small>{o.area}</small>}
              {o.description && <p>{o.description}</p>}
              <div className="listing-foot">
                <span>{money(o.price)}<small>{pending.kind === 'hotel' ? ' total' : pending.kind === 'flight' ? (back ? ' round trip' : ' round trip from') : ''}</small></span>
                {o.flight && <span className="listing-more">Details</span>}
                <button className="btn btn-accent sm" disabled={disabled}
                  onClick={(e) => { e.stopPropagation(); onPick(pickMsg(o)) }}>Choose</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      {open && <FlightDetail option={open} back={back} disabled={disabled} onClose={() => setOpen(null)} onPick={() => onPick(pickMsg(open))} />}
      <button className="listings-any" disabled={disabled} onClick={() => onPick(pending.kind === 'flight' ? `You choose the best-value flight ${back ? 'back' : 'there'} for me.` : 'You choose the best value for me.')}>
        Not sure? Let Otto choose →
      </button>
    </div>
  )
}

export default Listings
