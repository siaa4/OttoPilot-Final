import './Share.css'

// Save the finished itinerary: as a PDF, or into Google Calendar (every flight, the stay and each day's plans).
function Share({ trip }) {
  function calendar() {
    // Download the trip's calendar file, then open Google Calendar's import page to add it.
    const a = document.createElement('a')
    a.href = `/agent/trips/${trip.trip_id}/calendar.ics`
    a.download = ''
    a.click()
    setTimeout(() => window.open('https://calendar.google.com/calendar/r/settings/export', '_blank', 'noopener'), 400)
  }
  return (
    <div className="share">
      <span className="share-label">Save your itinerary</span>
      <a className="share-btn" href={`/agent/trips/${trip.trip_id}/pdf`} target="_blank" rel="noreferrer">📄 PDF</a>
      <button className="share-btn" onClick={calendar} title="Downloads your trip, then opens Google Calendar's Import page: choose the file and click Import">
        📅 Google Calendar
      </button>
    </div>
  )
}

export default Share
