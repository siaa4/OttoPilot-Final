import { useState } from 'react'
import { api } from '../trip'
import './Share.css'

// Send the finished itinerary: text message, email, PDF, or copy.
function Share({ trip }) {
  const [msg, setMsg] = useState('')
  const get = () => api(`/agent/trips/${trip.trip_id}/share`)

  async function sms() {
    const { text } = await get()
    window.location.href = `sms:?&body=${encodeURIComponent(text)}` // opens Messages with the itinerary filled in
  }
  async function email() {
    const { subject, text } = await get()
    window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`
  }
  async function copy() {
    const { text } = await get()
    await navigator.clipboard.writeText(text)
    setMsg('Copied!'); setTimeout(() => setMsg(''), 1800)
  }

  return (
    <div className="share">
      <span className="share-label">Send your itinerary</span>
      <button className="share-btn" onClick={sms}>💬 Text</button>
      <button className="share-btn" onClick={email}>✉️ Email</button>
      <a className="share-btn" href={`/agent/trips/${trip.trip_id}/pdf`} target="_blank" rel="noreferrer">📄 PDF</a>
      <button className="share-btn" onClick={copy}>{msg || '📋 Copy'}</button>
    </div>
  )
}

export default Share
