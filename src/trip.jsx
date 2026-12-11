import { createContext, useContext, useEffect, useState } from 'react'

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
  // Remember the current trip across reloads.
  const [trip, setTrip] = useState(() => { try { return JSON.parse(localStorage.getItem('otto.trip')) } catch { return null } })
  useEffect(() => {
    if (trip) localStorage.setItem('otto.trip', JSON.stringify(trip))
    else localStorage.removeItem('otto.trip')
  }, [trip])
  // Signed-in traveler ({ user_id, full_name, email_address }); null = guest.
  const [user, setUserRaw] = useState(() => { try { return JSON.parse(localStorage.getItem('otto.user')) } catch { return null } })
  const setUser = (u) => {
    setUserRaw(u)
    if (u) localStorage.setItem('otto.user', JSON.stringify(u))
    else localStorage.removeItem('otto.user')
    setTrip(null); setItin(null); setChat([]) // a guest trip doesn't carry into an account, and vice versa
  }
  const [itin, setItin] = useState(null)
  const [chat, setChat] = useState([]) // { role: 'user' | 'otto', text }
  useEffect(() => {
    if (!trip || itin) return
    // A slow or failed load shouldn't wipe the trip (cards, budget and summary would vanish): try again a few times.
    let stop = false
    const load = (n) => api(`/agent/trips/${trip.trip_id}/itinerary`).then((r) => !stop && setItin(r))
      .catch((e) => { if (!stop && n < 3) setTimeout(() => load(n + 1), 1500 * (n + 1)); else if (/not found/i.test(e.message)) setTrip(null) })
    load(0)
    return () => { stop = true }
  }, [trip?.trip_id])
  const [thinking, setThinking] = useState(false) // Otto is writing a reply

  async function createTrip(details, { kickoff = false } = {}) {
    const t = await api('/agent/trips', { ...details, user_id: user?.user_id })
    setTrip({ ...t, ...details })
    setItin(null)
    setChat([])
    if (kickoff) {
      // Otto speaks first and asks what it needs (budget, who's going, interests…).
      setThinking(true)
      api(`/agent/trips/${t.trip_id}/kickoff`, { user_id: t.user_id })
        .then((r) => { setChat([{ role: 'otto', text: r.reply }]); if (r.itinerary) setItin(r.itinerary) })
        .catch((e) => setChat([{ role: 'otto', text: `Otto couldn't start: ${e.message}` }]))
        .finally(() => setThinking(false))
    }
    return t
  }

  // Sends a chat message to Otto. Creates nothing: needs a trip first.
  async function ask(text) {
    if (!trip) throw new Error('Start a trip in Plan first so Otto knows where you are going.')
    setChat((c) => [...c, { role: 'user', text }])
    setThinking(true)
    try {
      const r = await api(`/agent/trips/${trip.trip_id}/chat`, { user_id: trip.user_id, message: text })
      setChat((c) => [...c, { role: 'otto', text: r.reply }])
      if (r.itinerary) setItin(r.itinerary)
    } catch (e) {
      setChat((c) => [...c, { role: 'otto', text: `Otto couldn't answer: ${e.message}` }])
    }
    setThinking(false)
  }

  // Reopen a saved trip (a row from GET /agent/users/{id}/trips), with its chat history.
  async function openTrip(row) {
    setItin(null)
    setChat([])
    setTrip({
      trip_id: row.trip_id, user_id: row.user_id, origin: row.departing_from, city: row.city,
      country: row.country, start: row.start_date, end: row.end_date, budget: Number(row.budget), vibe: row.vibe,
    })
    api(`/agent/trips/${row.trip_id}/itinerary`).then(setItin).catch(() => {})
    try {
      const msgs = await api(`/agent/trips/${row.trip_id}/messages`)
      setChat(msgs.map((m) => ({ role: m.sender === 'user' ? 'user' : 'otto', text: m.content })))
    } catch { /* no history yet */ }
  }

  // Delete a trip for good; if it's the one open, close it too.
  async function deleteTrip(tripId) {
    await api(`/agent/trips/${tripId}/delete`, {})
    if (trip?.trip_id === tripId) { setTrip(null); setItin(null); setChat([]) }
  }

  return (
    <TripCtx.Provider value={{ trip, itin, setItin, chat, setChat, createTrip, ask, thinking, user, setUser, openTrip, deleteTrip }}>
      {children}
    </TripCtx.Provider>
  )
}

export const useTrip = () => useContext(TripCtx)
