import { createContext, useContext, useState } from 'react'

// One trip shared by Plan, Ask Otto and Stays. Talks to the agent API (backend/agent/api.py).
export async function api(path, body) {
  let r
  try {
    r = await fetch(path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new Error("Can't reach the agent server. Start it: cd backend && uvicorn agent.api:app --port 8000")
  }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.detail || `Request failed (${r.status})`)
  return j
}

const TripCtx = createContext(null)

export function TripProvider({ children }) {
  const [trip, setTrip] = useState(null) // { trip_id, user_id, city, ... }
  const [itin, setItin] = useState(null)
  const [chat, setChat] = useState([]) // { role: 'user' | 'otto', text }

  async function createTrip(details) {
    const t = await api('/agent/trips', details)
    setTrip({ ...t, ...details })
    setItin(null)
    setChat([])
    return t
  }

  // Sends a chat message to Otto. Creates nothing: needs a trip first.
  async function ask(text) {
    if (!trip) throw new Error('Start a trip in Plan first so Otto knows where you are going.')
    setChat((c) => [...c, { role: 'user', text }])
    try {
      const r = await api(`/agent/trips/${trip.trip_id}/chat`, { user_id: trip.user_id, message: text })
      setChat((c) => [...c, { role: 'otto', text: r.reply }])
      if (r.itinerary) setItin(r.itinerary)
    } catch (e) {
      setChat((c) => [...c, { role: 'otto', text: `Otto couldn't answer: ${e.message}` }])
    }
  }

  return (
    <TripCtx.Provider value={{ trip, itin, setItin, chat, setChat, createTrip, ask }}>
      {children}
    </TripCtx.Provider>
  )
}

export const useTrip = () => useContext(TripCtx)
