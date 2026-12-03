import { useState } from 'react'
import './StaySearch.css'

function StaySearch() {
  const [destination, setDestination] = useState('')
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [guests, setGuests] = useState(1)
  const [rooms, setRooms] = useState(1)

  function handleSearch(event) {
    event.preventDefault()

    console.log({
      destination,
      checkIn,
      checkOut,
      guests,
      rooms
    })
  }

  return (
    <div className="stay-container">
      <h2>Where are you staying?</h2>

      <form onSubmit={handleSearch}>
        <label>Destination</label>
        <input
          type="text"
          placeholder="Where are you going?"
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          required
        />

        <label>Check-in</label>
        <input
          type="date"
          value={checkIn}
          onChange={(event) => setCheckIn(event.target.value)}
          required
        />

        <label>Check-out</label>
        <input
          type="date"
          min={checkIn || undefined}
          value={checkOut}
          onChange={(event) => setCheckOut(event.target.value)}
          required
        />

        <label>Guests</label>
        <input
          type="number"
          min="1"
          value={guests}
          onChange={(event) => setGuests(Number(event.target.value))}
        />

        <label>Rooms</label>
        <input
          type="number"
          min="1"
          value={rooms}
          onChange={(event) => setRooms(Number(event.target.value))}
        />

        <button type="submit">Search Stays</button>
      </form>
    </div>
  )
}

export default StaySearch