import './Listings.css'

const money = (n) => `$${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 0 })}`
const ICON = { flight: '✈', hotel: '🛏', restaurant: '🍽', activity: '📍' }
const TITLE = { flight: 'Pick your flight', hotel: 'Pick where you stay', restaurant: 'Pick a place to eat', activity: 'Pick an activity' }

// Listings Otto wants the traveler to choose from (flights, hotels, …). Picking one tells Otto.
function Listings({ pending, onPick, disabled }) {
  if (!pending?.options?.length) return null
  const cheapest = Math.min(...pending.options.map((o) => o.price))
  return (
    <div className="listings">
      <h4>{pending.prompt || TITLE[pending.kind]}{pending.day_number ? ` · Day ${pending.day_number}` : ''}</h4>
      <div className="listings-row">
        {pending.options.map((o) => (
          <article key={o.id} className={'listing kind-' + pending.kind}>
            <div className="listing-photo" style={o.image ? { backgroundImage: `url("${o.image}")` } : undefined}>
              {!o.image && <span>{ICON[pending.kind]}</span>}
              {o.price === cheapest && pending.options.length > 1 && <em>Lowest price</em>}
            </div>
            <div className="listing-body">
              <b>{o.name}</b>
              {o.area && <small>{o.area}</small>}
              {o.description && <p>{o.description}</p>}
              <div className="listing-foot">
                <span>{money(o.price)}<small>{pending.kind === 'hotel' ? ' total' : pending.kind === 'flight' ? ' round trip' : ''}</small></span>
                <button className="btn btn-accent sm" disabled={disabled}
                  onClick={() => onPick(pending.kind === 'flight'
                    ? `I'll take the ${o.name} flight (option ${o.id}) for ${money(o.price)}.`
                    : `I'll take ${o.name} for ${money(o.price)}.`)}>Choose</button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <button className="listings-any" disabled={disabled} onClick={() => onPick('You choose the best value for me.')}>
        Not sure? Let Otto choose →
      </button>
    </div>
  )
}

export default Listings
