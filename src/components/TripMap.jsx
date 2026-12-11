import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import PlaceDetail from './PlaceDetail'

export const DAY_COLORS = ['#ff5a36', '#2563eb', '#16a34a', '#9333ea', '#d97706', '#0891b2', '#db2777']

// Every stop as a numbered pin, each day's stops joined by a route line in that day's color.
function TripMap({ itin }) {
  const el = useRef(null)
  const map = useRef(null)
  const layer = useRef(null)
  const [day, setDay] = useState(0) // 0 = all days
  const [open, setOpen] = useState(null) // the stop whose pin was clicked

  useEffect(() => {
    map.current = L.map(el.current, { scrollWheelZoom: false, zoomControl: true })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors', maxZoom: 19,
    }).addTo(map.current)
    layer.current = L.layerGroup().addTo(map.current)
    return () => map.current.remove()
  }, [])

  useEffect(() => {
    const g = layer.current
    g.clearLayers()
    const pts = []
    for (const d of itin.days) {
      if (day && d.day_number !== day) continue
      const color = DAY_COLORS[(d.day_number - 1) % DAY_COLORS.length]
      const stops = d.items.filter((i) => i.item_type !== 'flight' && i.lat != null)
      stops.forEach((i, n) => {
        const icon = L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 14],
          html: `<div class="map-pin" style="background:${color}">${n + 1}</div>` })
        // Clicking a numbered pin zooms straight to it and opens that place.
        L.marker([i.lat, i.lng], { icon, title: i.item_name })
          .on('click', () => {
            map.current.flyTo([i.lat, i.lng], 17, { duration: 0.6 })
            setOpen(i)
          })
          .addTo(g)
        pts.push([i.lat, i.lng])
      })
      if (stops.length > 1) {
        L.polyline(stops.map((i) => [i.lat, i.lng]), { color, weight: 4, opacity: 0.75, dashArray: '8 8' }).addTo(g)
      }
    }
    if (pts.length) map.current.fitBounds(pts, { padding: [40, 40], maxZoom: 15 })
    else if (itin.center) map.current.setView(itin.center, 12)
  }, [itin, day])

  const missing = itin.days.flatMap((d) => d.items).filter((i) => i.item_type !== 'flight' && i.lat == null).length

  return (
    <div className="tv-map">
      <div className="tv-map-days">
        <button className={day === 0 ? 'on' : ''} onClick={() => setDay(0)}>All days</button>
        {itin.days.map((d) => (
          <button key={d.day_number} className={day === d.day_number ? 'on' : ''} onClick={() => setDay(d.day_number)}>
            <i style={{ background: DAY_COLORS[(d.day_number - 1) % DAY_COLORS.length] }} /> Day {d.day_number}
          </button>
        ))}
      </div>
      <div ref={el} className="tv-map-canvas" />
      {open && <PlaceDetail onClose={() => setOpen(null)} city={itin.trip?.city || ''}
        place={{ ...open, name: open.item_name, area: open.address }} />}
      {missing > 0 && <p className="pl-muted">{missing} stop{missing > 1 ? 's' : ''} couldn't be placed on the map.</p>}
    </div>
  )
}

export default TripMap
