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
function ItemCard({ item }) {
  const opts = item.price_options || []
  const tier = priceTier(item)
  const cheapest = opts.length > 1 && Math.round(item.cost) === Math.round(Math.min(...opts.map((o) => o.price)))
  return (
    <article className="item-card">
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
      </div>
    </article>
  )
}

export default ItemCard
