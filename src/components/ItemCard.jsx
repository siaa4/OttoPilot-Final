import './ItemCard.css'

const money = (n) => `$${Number(n || 0).toFixed(0)}`
const ICON = { hotel: '🛏', restaurant: '🍽', activity: '📍', flight: '✈' }

// One itinerary item: photo, name, when, and the price tiers Otto found (the picked tier is highlighted).
function ItemCard({ item }) {
  const opts = item.price_options || []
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
