import { useEffect, useState } from 'react'
import { api } from '../trip'
import { createPortal } from 'react-dom'
import './PlaceDetail.css'

const money = (n) => (Number(n) ? `$${Math.round(n)}` : 'Free')

// Click into an idea or a stop on the itinerary: what it is, why it's fun, cost, and where to book.
function PlaceDetail({ place, city, onClose, picked, onToggle }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  // The place's real record (official site, its own Google Maps page, address, rating, hours).
  const [info, setInfo] = useState(null)
  const [loading, setLoading] = useState(place.item_type !== 'hotel')
  useEffect(() => {
    if (place.item_type === 'hotel') return
    api(`/agent/place?name=${encodeURIComponent(place.name)}&city=${encodeURIComponent(city)}&site=${encodeURIComponent(place.website || '')}`)
      .then((r) => setInfo(r && (r.maps || r.website || r.wiki) ? r : null)).catch(() => {}).finally(() => setLoading(false))
  }, [place.name, city, place.item_type])

  const where = info?.address || [place.area || place.address, city].filter(Boolean).join(', ')
  const isFood = place.item_type === 'restaurant' || place.kind === 'restaurant' || place.category === 'Food & drink'
  // Only links the server checked: the place's official site (from Maps, or the AI's guess if it really loads),
  // its booking page, and its Wikipedia article. Maps is just the map button, never the "book" button.
  const site = info?.website || (place.item_type === 'hotel' && place.link) || ''
  const mapLink = info?.maps || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${place.name}, ${city}`)}`
  const bookLink = place.item_type === 'hotel' && place.link ? place.link : info?.book || ''
  const free = !Number(place.cost)

  return createPortal(
    <div className="pd-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pd" role="dialog" aria-label={place.name}>
        <button className="pd-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="pd-photo" style={place.image || info?.photo ? { backgroundImage: `url("${place.image || info.photo}")` } : undefined}>
          {(place.category || place.item_type) && <em>{place.category || place.item_type}</em>}
        </div>
        <div className="pd-body">
          <h2>{place.name}</h2>
          {info?.rating && <p className="pd-rating">★ {Number(info.rating).toFixed(1)}{info.reviews ? ` · ${Number(info.reviews).toLocaleString()} Google reviews` : ''}{info.type ? ` · ${info.type}` : ''}</p>}
          <p className="pd-facts">
            {where && <span>📍 {where}</span>}
            {(place.time_of_day) && <span>🕑 {place.time_of_day}{place.hours ? ` · about ${place.hours}h` : ''}</span>}
            <span>💵 {money(place.cost)}{place.item_type === 'hotel' ? ' whole stay' : ' per person'}</span>
          </p>
          {place.description && <p className="pd-desc">{place.description}</p>}
          {(info?.hours || info?.open_state || info?.phone) && (
            <p className="pd-facts">
              {(info.open_state || info.hours) && <span>🕘 {info.open_state || info.hours}</span>}
              {info.phone && <span>📞 {info.phone}</span>}
            </p>
          )}
          {place.why && <p className="pd-why"><b>Why it's worth it:</b> {place.why}</p>}
          <div className="pd-actions">
            {loading && <span className="pd-loading">Finding the exact place…</span>}
            {bookLink && <a className="btn btn-accent sm" href={bookLink} target="_blank" rel="noreferrer">
              {isFood ? 'Reserve ↗' : place.item_type === 'hotel' ? 'Open listing ↗' : 'Book / tickets ↗'}
            </a>}
            {site && site !== bookLink && <a className={'btn sm ' + (bookLink ? 'btn-ghost' : 'btn-accent')} href={site} target="_blank" rel="noreferrer">
              {bookLink || free ? 'Official site ↗' : isFood ? 'Official site · reserve ↗' : 'Official site · tickets ↗'}</a>}
            {info?.wiki && <a className="btn btn-ghost sm" href={info.wiki} target="_blank" rel="noreferrer">About it ↗</a>}
            <a className="btn btn-ghost sm" href={mapLink} target="_blank" rel="noreferrer">Map &amp; reviews ↗</a>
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
