import { useState } from 'react'
import { useTrip } from '../trip'
import './StaySearch.css'

// Prefills from the current trip and hands the search to Otto, who has the hotel tools.
function StaySearch({ goChat, goPlan }) {
  const { trip, ask } = useTrip()
  const [destination, setDestination] = useState(trip?.city || '')
  const [checkIn, setCheckIn] = useState(trip?.start || '')
  const [checkOut, setCheckOut] = useState(trip?.end || '')
  const [guests, setGuests] = useState(1)
  const [rooms, setRooms] = useState(1)

  function handleSearch(event) {
    event.preventDefault()
    if (!trip) return goPlan()
    goChat()
    ask(`Find me a place to stay in ${destination} from ${checkIn} to ${checkOut} for ${guests} guest${guests > 1 ? 's' : ''}, ${rooms} room${rooms > 1 ? 's' : ''}, within my budget.`)
  }

  return (
    <div className="stay-container">
      <h2>Where are you staying?</h2>
      <p className="stay-sub">Hotels and stays that fit your trip budget.</p>

      <form className="stay-form" onSubmit={handleSearch}>
        <div className="field">
          <label>Destination</label>
          <input
            type="text"
            placeholder="Where are you going?"
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label>Check-in</label>
          <input
            type="date"
            value={checkIn}
            onChange={(event) => setCheckIn(event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label>Check-out</label>
          <input
            type="date"
            min={checkIn || undefined}
            value={checkOut}
            onChange={(event) => setCheckOut(event.target.value)}
            required
          />
        </div>

        <div className="field">
          <label>Guests</label>
          <input
            type="number"
            min="1"
            value={guests}
            onChange={(event) => setGuests(Number(event.target.value))}
          />
        </div>

        <div className="field">
          <label>Rooms</label>
          <input
            type="number"
            min="1"
            value={rooms}
            onChange={(event) => setRooms(Number(event.target.value))}
          />
        </div>

        <button type="submit">{trip ? 'Ask Otto for stays' : 'Plan a trip first'}</button>
      </form>
    </div>
  )
}

export default StaySearch