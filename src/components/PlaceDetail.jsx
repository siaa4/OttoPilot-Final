import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import './PlaceDetail.css'

const money = (n) => (Number(n) ? `$${Math.round(n)}` : 'Free')
const google = (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`

// Click into an idea or a stop on the itinerary: what it is, why it's fun, cost, and where to book.
function PlaceDetail({ place, city, onClose, picked, onToggle }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const where = [place.area || place.address, city].filter(Boolean).join(', ')
  const isFood = place.item_type === 'restaurant' || place.category === 'Food & drink'
  const bookQ = `${place.name} ${city} ${isFood ? 'reservation' : 'tickets'}`
  const site = place.website || (place.link && !place.link.includes('google.com/search') ? place.link : '')

  return createPortal(
    <div className="pd-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pd" role="dialog" aria-label={place.name}>
        <button className="pd-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="pd-photo" style={place.image ? { backgroundImage: `url("${place.image}")` } : undefined}>
          {(place.category || place.item_type) && <em>{place.category || place.item_type}</em>}
        </div>
        <div className="pd-body">
          <h2>{place.name}</h2>
          <p className="pd-facts">
            {where && <span>📍 {where}</span>}
            {(place.time_of_day) && <span>🕑 {place.time_of_day}{place.hours ? ` · about ${place.hours}h` : ''}</span>}
            <span>💵 {money(place.cost)}{place.item_type === 'hotel' ? ' whole stay' : ' per person'}</span>
          </p>
          {place.description && <p className="pd-desc">{place.description}</p>}
          {place.why && <p className="pd-why"><b>Why it's worth it:</b> {place.why}</p>}
          <div className="pd-actions">
            <a className="btn btn-accent sm" href={place.item_type === 'hotel' && place.link ? place.link : google(bookQ)} target="_blank" rel="noreferrer">
              {isFood ? 'Reserve ↗' : place.item_type === 'hotel' ? 'Open listing ↗' : 'Book / tickets ↗'}
            </a>
            {site && <a className="btn btn-ghost sm" href={site} target="_blank" rel="noreferrer">Website ↗</a>}
            <a className="btn btn-ghost sm" href={`https://www.google.com/maps/search/${encodeURIComponent(`${place.name} ${city}`)}`} target="_blank" rel="noreferrer">Map ↗</a>
            <a className="btn btn-ghost sm" href={google(`${place.name} ${city} reviews`)} target="_blank" rel="noreferrer">Reviews ↗</a>
            {onToggle && (
              <button className={'btn sm ' + (picked ? 'btn-dark' : 'btn-accent')} onClick={() => { onToggle(); onClose() }}>
                {picked ? '✓ Picked (remove)' : '+ Pick this'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default PlaceDetail
