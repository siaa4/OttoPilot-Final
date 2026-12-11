import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { api, useTrip } from '../trip'
import './Account.css'

const fmt = (s) => s ? new Date(s + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''

// Nav button: "Log in" for guests; the traveler's name, saved trips and log out once signed in.
export default function Account({ goChat }) {
  const { user, setUser, openTrip, trip } = useTrip()
  const [open, setOpen] = useState(false)
  const [trips, setTrips] = useState([])

  useEffect(() => {
    if (open && user) api(`/agent/users/${user.user_id}/trips`).then(setTrips).catch(() => setTrips([]))
  }, [open, user?.user_id, trip?.trip_id])

  if (!user) return (
    <>
      <button className="btn btn-ghost sm" onClick={() => setOpen(true)}>Log in / Sign up</button>
      {open && <AuthModal onClose={() => setOpen(false)} onDone={(u) => { setUser(u); setOpen(false) }} />}
    </>
  )

  const remove = async (id) => {
    await api(`/agent/trips/${id}/delete`, {})
    setTrips((t) => t.filter((x) => x.trip_id !== id))
  }

  return (
    <div className="acct">
      <button className="acct-me" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="acct-av">{user.full_name.slice(0, 1).toUpperCase()}</span>
        {user.full_name.split(' ')[0]}
      </button>
      {open && (
        <div className="acct-menu">
          <p className="acct-label">Your trips</p>
          {!trips.length && <p className="acct-empty">No saved trips yet. Plan one and it shows up here.</p>}
          {trips.map((t) => (
            <div key={t.trip_id} className={'acct-trip' + (t.trip_id === trip?.trip_id ? ' on' : '')}>
              <button onClick={async () => { await openTrip(t); setOpen(false); goChat() }}>
                <b>{t.city}</b>
                <span>{fmt(t.start_date)} – {fmt(t.end_date)} · {t.status === 'planned' ? 'Planned' : 'Draft'}</span>
              </button>
              <button className="acct-x" title="Delete trip" onClick={() => remove(t.trip_id)}>×</button>
            </div>
          ))}
          <button className="acct-out" onClick={() => { setUser(null); setOpen(false) }}>Log out</button>
        </div>
      )}
    </div>
  )
}

// gate = the welcome screen shown when the app opens: sign up first, no close button, guest link at the bottom.
export function AuthModal({ onClose, onDone, gate = false }) {
  const [mode, setMode] = useState(gate ? 'signup' : 'login')
  const [f, setF] = useState({ name: '', email: '', password: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })

  const submit = async (e) => {
    e.preventDefault()
    setErr(''); setBusy(true)
    try {
      onDone(await api(`/agent/auth/${mode}`, mode === 'signup' ? f : { email: f.email, password: f.password }))
    } catch (x) { setErr(x.message) }
    setBusy(false)
  }

  // Portal: the sticky nav's backdrop-filter would otherwise trap this fixed overlay.
  return createPortal(
    <div className={'auth-back' + (gate ? ' gate' : '')} onClick={(e) => !gate && e.target === e.currentTarget && onClose()}>
      {gate && (
        <div className="gate-sky" aria-hidden="true">
          <span className="gate-glow g1" /><span className="gate-glow g2" /><span className="gate-glow g3" />
          {[0, 1, 2, 3, 4].map((i) => <span key={i} className={'gate-plane p' + i}>✈</span>)}
        </div>
      )}
      <form className="auth" onSubmit={submit}>
        {!gate && <button type="button" className="auth-close" onClick={onClose} aria-label="Close">×</button>}
        {gate && <div className="auth-logo">✈ OttoPilot</div>}
        <h2>{mode === 'login' ? 'Welcome back' : gate ? 'Meet Otto, your trip planner' : 'Create your account'}</h2>
        <p>{gate && mode === 'signup' ? 'Make an account so Otto remembers every trip and chat.' : 'Save your trips and come back to them anytime.'}</p>
        {mode === 'signup' && <label><span>Name</span><input required value={f.name} onChange={set('name')} autoFocus /></label>}
        <label><span>Email</span><input required type="email" value={f.email} onChange={set('email')} autoFocus={mode === 'login'} /></label>
        <label><span>Password</span><input required type="password" minLength={6} value={f.password} onChange={set('password')} /></label>
        {err && <p className="auth-err">{err}</p>}
        <button className="btn btn-accent" disabled={busy}>{busy ? '…' : mode === 'login' ? 'Log in' : 'Sign up'}</button>
        <button type="button" className="auth-switch" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setErr('') }}>
          {mode === 'login' ? "New here? Create an account" : 'Have an account? Log in'}
        </button>
        {gate && <button type="button" className="auth-guest" onClick={onClose}>Continue as guest</button>}
      </form>
    </div>,
    document.body,
  )
}
