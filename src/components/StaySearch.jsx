import { useState } from 'react'
import { DayPicker } from 'react-day-picker'
import { format, parseISO, isValid } from 'date-fns'
import 'react-day-picker/style.css'
import './StaySearch.css'

const DESTINATIONS = [
  'New York, NY',
  'Norfolk, VA',
  'Virginia Beach, VA',
  'Charleston, SC',
  'Baltimore, MD',
]

function toDateOrUndefined(dateStr) {
  if (!dateStr) return undefined
  const parsed = parseISO(dateStr)
  return isValid(parsed) ? parsed : undefined
}

function StaySearch() {
  const [destination, setDestination] = useState('')
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [guests, setGuests] = useState(1)
  const [rooms, setRooms] = useState(1)
  const [showCalendar, setShowCalendar] = useState(false)

  const selectedRange = {
    from: toDateOrUndefined(checkIn),
    to: toDateOrUndefined(checkOut),
  }

  function handleRangeSelect(range) {
    if (!range) {
      setCheckIn('')
      setCheckOut('')
      return
    }

    setCheckIn(range.from ? format(range.from, 'yyyy-MM-dd') : '')
    setCheckOut(range.to ? format(range.to, 'yyyy-MM-dd') : '')
  }

  function handleSearch(event) {
    event.preventDefault()

    console.log({
      destination,
      checkIn,
      checkOut,
      guests,
      rooms,
    })
  }

  return (
    <div className="stay-container">
      <h2>Where are you staying?</h2>

      <form onSubmit={handleSearch}>
        <label>Destination</label>
        <input
          type="text"
          list="destination-options"
          placeholder="Where are you going?"
          value={destination}
          onChange={(event) => setDestination(event.target.value)}
          required
        />
        <datalist id="destination-options">
          {DESTINATIONS.map((place) => (
            <option key={place} value={place} />
          ))}
        </datalist>

        <label>Check-in</label>
        <input
          type="date"
          value={checkIn}
          onFocus={() => setShowCalendar(true)}
          onChange={(event) => setCheckIn(event.target.value)}
          required
        />

        <label>Check-out</label>
        <input
          type="date"
          min={checkIn || undefined}
          value={checkOut}
          onFocus={() => setShowCalendar(true)}
          onChange={(event) => setCheckOut(event.target.value)}
          required
        />

        <button
          type="button"
          onClick={() => setShowCalendar((prev) => !prev)}
        >
          {showCalendar ? 'Hide Calendar' : 'Show Calendar'}
        </button>

        {showCalendar && (
          <DayPicker
            mode="range"
            selected={selectedRange}
            onSelect={handleRangeSelect}
          />
        )}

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