import { useEffect, useState } from 'react'
import { api, useTrip } from '../trip'
import './TripList.css'

// The signed-in traveler's trips, each one its own chat with Otto. Click to reopen that chat.
function TripList({ onOpen, empty = 'No trips yet.', compact = false }) {
  const { user, trip, openTrip, deleteTrip } = useTrip()
  const [trips, setTrips] = useState([])
  const [asking, setAsking] = useState(null) // trip_id waiting for 'Delete?' confirmation
  useEffect(() => {
    if (user) api(`/agent/users/${user.user_id}/trips`).then(setTrips).catch(() => setTrips([]))
  }, [user?.user_id, trip?.trip_id])
  if (!user) return null
  if (!trips.length) return <p className="tl-empty">{empty}</p>
  return (
    <div className={'tl' + (compact ? ' compact' : '')}>
      {trips.map((t) => (
        <div key={t.trip_id} className={'tl-item' + (t.trip_id === trip?.trip_id ? ' on' : '')}>
          <button className="tl-open" onClick={async () => { await openTrip(t); onOpen?.() }}>
            <b>{t.city}</b>
            <span>{t.start_date} → {t.end_date}</span>
            <span className={'tl-status ' + t.status}>{t.status === 'planned' ? 'Planned' : 'Draft'}</span>
          </button>
          {asking === t.trip_id ? (
            <div className="tl-confirm">
              <span>Delete this trip?</span>
              <button className="yes" onClick={async () => { await deleteTrip(t.trip_id); setTrips((x) => x.filter((y) => y.trip_id !== t.trip_id)); setAsking(null) }}>Delete</button>
              <button onClick={() => setAsking(null)}>Keep</button>
            </div>
          ) : (
            <button className="tl-del" title="Delete trip" aria-label={`Delete ${t.city} trip`} onClick={() => setAsking(t.trip_id)}>🗑</button>
          )}
        </div>
      ))}
    </div>
  )
}

export default TripList
