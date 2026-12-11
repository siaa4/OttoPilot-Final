import { useEffect, useMemo, useRef, useState } from 'react'
import Globe from 'react-globe.gl'

// Welcome screen background: a slowly spinning night Earth with glowing flight paths shooting between cities.
export const CITIES = [
  [40.64, -73.78], [51.47, -0.45], [38.72, -9.14], [35.68, 139.69], [25.76, -80.19], [-33.92, 18.42],
  [64.15, -21.94], [-8.34, 115.09], [19.43, -99.13], [48.86, 2.35], [1.35, 103.99], [-33.87, 151.21],
  [25.25, 55.36], [-22.81, -43.25], [37.62, -122.38], [6.45, 3.4], [41.0, 28.97], [19.09, 72.87],
]
const COLORS = [['#ff5a36', '#ffb547'], ['#7fb4ff', '#ffffff'], ['#ffb547', '#ff5a36']]

export function randomArcs(n) {
  return Array.from({ length: n }, () => {
    const a = CITIES[Math.floor(Math.random() * CITIES.length)]
    let b = a
    while (b === a) b = CITIES[Math.floor(Math.random() * CITIES.length)]
    return {
      startLat: a[0], startLng: a[1], endLat: b[0], endLng: b[1],
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      time: 1800 + Math.random() * 2400, gap: 1 + Math.random() * 3,
    }
  })
}

// Tiny stars scattered across the sky, each twinkling at its own pace, plus an occasional shooting star.
const STARS = Array.from({ length: 160 }, () => ({
  left: Math.random() * 100, top: Math.random() * 100,
  size: Math.random() < 0.85 ? 1 + Math.random() : 2 + Math.random() * 1.5,
  delay: Math.random() * 6, dur: 2 + Math.random() * 4,
}))
export function Stars() {
  return (
    <div className="gate-stars" aria-hidden="true">
      {STARS.map((st, i) => (
        <i key={i} style={{ left: `${st.left}%`, top: `${st.top}%`, width: st.size, height: st.size,
          animationDelay: `${st.delay}s`, animationDuration: `${st.dur}s` }} />
      ))}
      <b className="gate-shooting" />
    </div>
  )
}

// Spin toward the cursor: right of center turns it right, left turns it left, faster near the edges.
export function followCursor(controls) {
  const follow = (e) => {
    const x = e.clientX / window.innerWidth - 0.5
    controls.autoRotateSpeed = Math.abs(x) < 0.05 ? 0.6 : x * 6
  }
  window.addEventListener('mousemove', follow)
  return () => window.removeEventListener('mousemove', follow)
}

export default function GateGlobe() {
  const g = useRef()
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight })
  const [arcs, setArcs] = useState(() => randomArcs(22))
  const points = useMemo(() => CITIES.map(([lat, lng]) => ({ lat, lng })), [])

  useEffect(() => {
    const c = g.current.controls()
    c.autoRotate = true
    c.autoRotateSpeed = 0.6
    c.enableZoom = false
    g.current.pointOfView({ lat: 20, lng: -20, altitude: 2.1 }, 0)
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    const unfollow = followCursor(c)
    const t = setInterval(() => setArcs(randomArcs(22)), 9000) // new routes every few seconds
    return () => { window.removeEventListener('resize', on); unfollow(); clearInterval(t) }
  }, [])

  return (
    <div className="gate-globe">
      <Stars />
      <Globe
        ref={g}
        width={size.w}
        height={size.h}
        backgroundColor="rgba(0,0,0,0)"
        globeImageUrl="/earth-night.jpg"
        bumpImageUrl="/earth-topology.png"
        showAtmosphere
        atmosphereColor="#ff7a4d"
        atmosphereAltitude={0.22}
        arcsData={arcs}
        arcColor="color"
        arcStroke={0.6}
        arcAltitudeAutoScale={0.45}
        arcDashLength={0.35}
        arcDashGap="gap"
        arcDashAnimateTime="time"
        arcsTransitionDuration={0}
        pointsData={points}
        pointColor={() => '#ffb547'}
        pointAltitude={0.01}
        pointRadius={0.35}
        ringsData={points}
        ringColor={() => (t) => `rgba(255,122,77,${1 - t})`}
        ringMaxRadius={3}
        ringPropagationSpeed={1.5}
        ringRepeatPeriod={1400}
      />
    </div>
  )
}
