import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import './StayDetail.css'

const money = (n) => `$${Math.round(n || 0).toLocaleString()}`

// One place to stay, opened in the app: photo gallery with arrows, rating, price, amenities, link to the real listing.
function StayDetail({ stay, onClose, onPick, disabled }) {
  const pics = stay.photos?.length ? stay.photos : stay.image ? [stay.image] : []
  const [n, setN] = useState(0)
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setN((x) => (x + 1) % (pics.length || 1))
      if (e.key === 'ArrowLeft') setN((x) => (x - 1 + (pics.length || 1)) % (pics.length || 1))
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose, pics.length])

  return createPortal(
    <div className="sd-back" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sd" role="dialog" aria-label={stay.name}>
        <button className="sd-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="sd-gallery" style={pics.length ? { backgroundImage: `url("${pics[n]}")` } : undefined}>
          {pics.length > 1 && <>
            <button className="sd-arrow l" onClick={() => setN((n - 1 + pics.length) % pics.length)} aria-label="Previous photo">‹</button>
            <button className="sd-arrow r" onClick={() => setN((n + 1) % pics.length)} aria-label="Next photo">›</button>
            <span className="sd-count">{n + 1} / {pics.length}</span>
          </>}
        </div>
        {pics.length > 1 && (
          <div className="sd-thumbs">
            {pics.map((p, i) => <button key={i} className={i === n ? 'on' : ''} style={{ backgroundImage: `url("${p}")` }} onClick={() => setN(i)} aria-label={`Photo ${i + 1}`} />)}
          </div>
        )}
        <div className="sd-body">
          <span className="pill">{stay.type || 'Place to stay'}</span>
          <h2>{stay.name}</h2>
          <p className="sd-meta">
            {stay.rating && <b>★ {Number(stay.rating).toFixed(1)}</b>}
            {stay.reviews && <span>{stay.reviews.toLocaleString()} reviews</span>}
            {stay.area && <span>Near {stay.area}</span>}
          </p>
          {stay.amenities?.length > 0 && (
            <ul className="sd-amen">{stay.amenities.map((a) => <li key={a}>{a}</li>)}</ul>
          )}
          <footer>
            <div><b>{money(stay.price)}</b><span>whole stay{stay.nightly ? ` · ${money(stay.nightly)}/night` : ''}</span></div>
            {stay.link && <a className="btn btn-ghost sm" href={stay.link} target="_blank" rel="noreferrer">Open listing ↗</a>}
            <button className="btn btn-accent" disabled={disabled} onClick={() => { onPick(); onClose() }}>Choose this place</button>
          </footer>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default StayDetail
