import { useEffect, useState } from 'react'
import { api, useTrip } from '../trip'
import './TripList.css'

// The signed-in traveler's trips, each one its own chat with Otto. Click to reopen that chat.
function TripList({ onOpen, empty = 'No trips yet.', compact = false }) {
  const { user, trip, openTrip } = useTrip()
  const [trips, setTrips] = useState([])
  useEffect(() => {
    if (user) api(`/agent/users/${user.user_id}/trips`).then(setTrips).catch(() => setTrips([]))
  }, [user?.user_id, trip?.trip_id])
  if (!user) return null
  if (!trips.length) return <p className="tl-empty">{empty}</p>
  return (
    <div className={'tl' + (compact ? ' compact' : '')}>
      {trips.map((t) => (
        <button key={t.trip_id} className={'tl-item' + (t.trip_id === trip?.trip_id ? ' on' : '')}
          onClick={async () => { await openTrip(t); onOpen?.() }}>
          <b>{t.city}</b>
          <span>{t.start_date} → {t.end_date}</span>
          <span className={'tl-status ' + t.status}>{t.status === 'planned' ? 'Planned' : 'Draft'}</span>
        </button>
      ))}
    </div>
  )
}

export default TripList
