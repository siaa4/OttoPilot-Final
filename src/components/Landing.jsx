import { useState } from 'react'
import './Landing.css'

// Stylized pins on the visible face of the planet (percent of the globe box).
const PLACES = [
  { city: 'Lisbon', country: 'Portugal', x: 44, y: 38 },
  { city: 'Tokyo', country: 'Japan', x: 78, y: 40 },
  { city: 'Miami', country: 'United States', x: 22, y: 47 },
  { city: 'Cape Town', country: 'South Africa', x: 53, y: 74 },
  { city: 'Reykjavik', country: 'Iceland', x: 40, y: 20 },
  { city: 'Bali', country: 'Indonesia', x: 72, y: 64 },
]

// Blobby "continents" drawn twice side by side so the texture can scroll forever.
const LAND = (
  <g fill="currentColor">
    <path d="M60 70c30-20 80-15 95 10s-5 55-30 70-35 50-55 40-25-45-35-70 0-40 25-50z" />
    <path d="M120 190c20-5 40 10 38 35s-20 60-35 70-20-20-22-45 0-55 19-60z" />
    <path d="M230 60c40-15 110-10 140 15s10 50-25 55-50 20-80 10-60-20-55-45 0-30 20-35z" />
    <path d="M250 150c25-5 50 15 45 45s-25 55-40 50-20-35-20-60 0-30 15-35z" />
    <path d="M340 190c25-10 50 5 45 25s-35 25-50 15-15-30 5-40z" />
    <path d="M190 30c15-8 35-5 35 8s-20 18-32 12-15-14-3-20z" />
  </g>
)

function Landing({ onLaunch }) {
  const [flying, setFlying] = useState(null) // place we are flying to, or 'any'

  function launch(place) {
    if (flying) return
    setFlying(place || 'any')
    setTimeout(() => onLaunch(place || null), 1500)
  }

  const target = flying && flying !== 'any' ? flying : { x: 50, y: 50 }

  return (
    <main className={'landing' + (flying ? ' is-flying' : '')}>
      <div className="stars" />
      <div className="globe-wrap">
        <div className="globe">
          <svg className="land" viewBox="0 0 400 300" preserveAspectRatio="none" aria-hidden="true">
            {LAND}
            <g transform="translate(400 0)">{LAND}</g>
          </svg>
          <div className="shade" />
          {PLACES.map((p) => (
            <button key={p.city} className="pin" style={{ left: p.x + '%', top: p.y + '%' }}
              onClick={() => launch(p)} aria-label={`Plan a trip to ${p.city}`}>
              <i /><span>{p.city}</span>
            </button>
          ))}
        </div>
        <div className="atmo" />
        {flying && (
          <div className="plane" style={{ '--tx': target.x + '%', '--ty': target.y + '%' }}>✈</div>
        )}
      </div>

      <div className="landing-copy">
        <h1>Where to?</h1>
        <button className="btn btn-accent launch" onClick={() => launch(null)}>Talk to Otto ✈</button>
      </div>
    </main>
  )
}

export default Landing
