import { useEffect, useRef, useState } from 'react'
import Globe from 'react-globe.gl'
import './Landing.css'

const PLACES = [
  { city: 'Lisbon', country: 'Portugal', lat: 38.72, lng: -9.14 },
  { city: 'Tokyo', country: 'Japan', lat: 35.68, lng: 139.69 },
  { city: 'Miami', country: 'United States', lat: 25.76, lng: -80.19 },
  { city: 'Cape Town', country: 'South Africa', lat: -33.92, lng: 18.42 },
  { city: 'Reykjavik', country: 'Iceland', lat: 64.15, lng: -21.94 },
  { city: 'Bali', country: 'Indonesia', lat: -8.34, lng: 115.09 },
  { city: 'Mexico City', country: 'Mexico', lat: 19.43, lng: -99.13 },
  { city: 'Paris', country: 'France', lat: 48.86, lng: 2.35 },
]

function useSize() {
  const [s, setS] = useState({ w: window.innerWidth, h: window.innerHeight - 67 })
  useEffect(() => {
    const on = () => setS({ w: window.innerWidth, h: window.innerHeight - 67 })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return s
}

function Landing({ onLaunch }) {
  const globe = useRef()
  const { w, h } = useSize()
  const [flying, setFlying] = useState(false)

  useEffect(() => {
    const g = globe.current
    if (!g) return
    const c = g.controls()
    c.autoRotate = true
    c.autoRotateSpeed = 0.35
    c.enableZoom = false
    g.pointOfView({ lat: 25, lng: -30, altitude: 1.75 }, 0)
  }, [])

  function launch(place) {
    if (flying) return
    setFlying(true)
    const g = globe.current
    g.controls().autoRotate = false
    if (place) g.pointOfView({ lat: place.lat, lng: place.lng, altitude: 1.3 }, 1100)
    // Plane crosses the screen (1.1s), the orange screen grows out of it (0.7s), then the trip form opens.
    setTimeout(() => onLaunch(place || null), 1750)
  }

  return (
    <main className={'landing' + (flying ? ' is-flying' : '')}>
      <Globe
        ref={globe}
        width={w}
        height={h}
        backgroundImageUrl="/night-sky.png"
        globeImageUrl="/earth-blue-marble.jpg"
        bumpImageUrl="/earth-topology.png"
        showAtmosphere
        atmosphereColor="#7fb4ff"
        atmosphereAltitude={0.2}
        htmlElementsData={PLACES}
        htmlAltitude={0.01}
        htmlElementVisibilityModifier={(el, visible) => {
          el.style.opacity = visible ? 1 : 0
          el.style.pointerEvents = visible ? 'auto' : 'none'
        }}
        htmlElement={(d) => {
          const el = document.createElement('button')
          el.className = 'pin'
          el.innerHTML = `<i></i><span>${d.city}</span>`
          el.setAttribute('aria-label', `Plan a trip to ${d.city}`)
          el.onclick = () => launch(d)
          return el
        }}
      />

      {flying && (
        <div className="takeoff" aria-hidden="true">
          <span className="takeoff-plane">✈</span>
          <span className="takeoff-wipe" />
        </div>
      )}

      <div className="landing-copy">
        <h1>Where to?</h1>
        <button className="btn btn-accent launch" onClick={() => launch(null)}>Talk to Otto ✈</button>
      </div>
    </main>
  )
}

export default Landing
