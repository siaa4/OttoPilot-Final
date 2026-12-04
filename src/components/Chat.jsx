import { useEffect, useRef, useState } from 'react'
import './Chat.css'

const TRIP_ID = 1
const USER_ID = 1
const starters = [
  'Plan a chill 4-day trip to Lisbon',
  'Cheapest flights to Miami next month',
  'Make Day 3 more relaxed',
  'What should I pack for Tokyo in spring?',
]

function Chat() {
  const [chats, setChats] = useState([{ id: 1, title: 'New trip', msgs: [] }])
  const [active, setActive] = useState(1)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef(null)
  const chat = chats.find((c) => c.id === active)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }) }, [chat.msgs.length, busy])

  function push(msg) {
    setChats((cs) => cs.map((c) => c.id === active
      ? { ...c, title: c.msgs.length ? c.title : msg.text.slice(0, 32), msgs: [...c.msgs, msg] }
      : c))
  }

  async function send(text) {
    const t = text.trim()
    if (!t || busy) return
    setInput('')
    push({ role: 'user', text: t })
    setBusy(true)
    try {
      const r = await fetch(`/agent/trips/${TRIP_ID}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: USER_ID, message: t }),
      })
      const data = await r.json()
      const reply = r.ok
        ? data.reply || data.message || data.text || JSON.stringify(data)
        : `Otto couldn't answer: ${data.detail || r.status}`
      push({ role: 'otto', text: reply })
    } catch {
      push({ role: 'otto', text: "I can't reach the agent server. Start the backend (uvicorn agent.api:app) and try again." })
    } finally {
      setBusy(false)
    }
  }

  function newChat() {
    const id = Date.now()
    setChats((cs) => [{ id, title: 'New trip', msgs: [] }, ...cs])
    setActive(id)
  }

  return (
    <div className="chat-shell">
      <aside className="side">
        <button className="new" onClick={newChat}>＋ New trip</button>
        <p className="side-label">Your trips</p>
        {chats.map((c) => (
          <button key={c.id} className={'side-item' + (c.id === active ? ' on' : '')} onClick={() => setActive(c.id)}>
            {c.title}
          </button>
        ))}
        <div className="side-foot">Otto plans around money <em>and</em> energy.</div>
      </aside>

      <section className="convo">
        <div className="stream">
          {chat.msgs.length === 0 ? (
            <div className="empty">
              <div className="otto-badge">✈</div>
              <h2>Where are we going?</h2>
              <div className="starters">
                {starters.map((s) => <button key={s} onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          ) : (
            chat.msgs.map((m, i) => (
              <div key={i} className={'msg ' + m.role}>
                {m.role === 'otto' && <div className="avatar">✈</div>}
                <div className="bubble">{m.text}</div>
              </div>
            ))
          )}
          {busy && <div className="msg otto"><div className="avatar">✈</div><div className="bubble typing"><i /><i /><i /></div></div>}
          <div ref={endRef} />
        </div>

        <form className="composer" onSubmit={(e) => { e.preventDefault(); send(input) }}>
          <textarea
            rows={1}
            placeholder="Message Otto…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input) } }}
          />
          <button type="submit" disabled={!input.trim() || busy} aria-label="Send">↑</button>
        </form>
        <p className="hint">Otto can make mistakes. Double-check prices before booking.</p>
      </section>
    </div>
  )
}

export default Chat
