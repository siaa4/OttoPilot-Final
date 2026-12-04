import { useEffect, useMemo, useRef, useState } from 'react'
import Globe from 'react-globe.gl'
import './Landing.css'

const HOME = { lat: 40.64, lng: -73.78 } // JFK, where flights start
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
  const [flying, setFlying] = useState(null)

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
    const dest = place || PLACES[0]
    setFlying(dest)
    const g = globe.current
    g.controls().autoRotate = false
    // Camera follows the flight: start over home, then glide to the destination.
    g.pointOfView({ lat: (HOME.lat + dest.lat) / 2, lng: (HOME.lng + dest.lng) / 2, altitude: 2 }, 900)
    setTimeout(() => g.pointOfView({ lat: dest.lat, lng: dest.lng, altitude: 1.1 }, 1200), 900)
    setTimeout(() => onLaunch(place || null), 2300)
  }

  const arcs = useMemo(() => (flying
    ? [{ startLat: HOME.lat, startLng: HOME.lng, endLat: flying.lat, endLng: flying.lng }]
    : []), [flying])

  // Plane rides the arc: a marker that moves along the great circle.
  const [t, setT] = useState(0)
  useEffect(() => {
    if (!flying) return
    let raf, t0
    const step = (now) => {
      t0 ??= now
      const p = Math.min(1, (now - t0) / 2000)
      setT(p)
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [flying])

  const plane = flying ? [{ ...interp(HOME, flying, t), plane: true }] : []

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
        arcsData={arcs}
        arcColor={() => ['rgba(255,255,255,.2)', '#ff5a36']}
        arcStroke={0.6}
        arcAltitudeAutoScale={0.45}
        arcDashLength={0.5}
        arcDashGap={0.15}
        arcDashAnimateTime={1200}
        htmlElementsData={[...PLACES, ...plane]}
        htmlAltitude={(d) => (d.plane ? 0.12 * Math.sin(Math.PI * t) + 0.02 : 0.01)}
        htmlElementVisibilityModifier={(el, visible) => { el.style.opacity = visible ? 1 : 0; el.style.pointerEvents = visible ? 'auto' : 'none' }}
        htmlElement={(d) => {
          const el = document.createElement('button')
          if (d.plane) {
            el.className = 'globe-plane'
            el.textContent = '✈'
            return el
          }
          el.className = 'pin'
          el.innerHTML = `<i></i><span>${d.city}</span>`
          el.setAttribute('aria-label', `Plan a trip to ${d.city}`)
          el.style.pointerEvents = 'auto'
          el.onclick = () => launch(d)
          return el
        }}
      />

      <div className="landing-copy">
        <h1>Where to?</h1>
        <button className="btn btn-accent launch" onClick={() => launch(null)}>Talk to Otto ✈</button>
      </div>
    </main>
  )
}

// Point along the great circle from a to b at fraction f.
function interp(a, b, f) {
  const r = Math.PI / 180
  const [la1, lo1, la2, lo2] = [a.lat * r, a.lng * r, b.lat * r, b.lng * r]
  const d = 2 * Math.asin(Math.sqrt(Math.sin((la2 - la1) / 2) ** 2 + Math.cos(la1) * Math.cos(la2) * Math.sin((lo2 - lo1) / 2) ** 2))
  if (!d) return { lat: a.lat, lng: a.lng }
  const A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d)
  const x = A * Math.cos(la1) * Math.cos(lo1) + B * Math.cos(la2) * Math.cos(lo2)
  const y = A * Math.cos(la1) * Math.sin(lo1) + B * Math.cos(la2) * Math.sin(lo2)
  const z = A * Math.sin(la1) + B * Math.sin(la2)
  return { lat: Math.atan2(z, Math.hypot(x, y)) / r, lng: Math.atan2(y, x) / r }
}

export default Landing
