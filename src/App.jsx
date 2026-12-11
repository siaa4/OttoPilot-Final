import { useState } from 'react'
import StaySearch from './components/StaySearch'
import Chat from './components/Chat'
import Planner from './components/Planner'
import Landing from './components/Landing'
import TripView from './components/TripView'
import Account, { AuthModal } from './components/Account'
import { TripProvider, useTrip } from './trip'
import { loadAirports } from './airports'

// Warm the airport list in the background so the From/To dropdowns are instant.
setTimeout(loadAirports, 1500)
import './App.css'

function Nav({ view, setView, onLogout }) {
  return (
    <header className="nav">
      <button className="logo" onClick={() => setView('home')}>
        <span className="logo-mark">✈</span> OttoPilot
      </button>
      <nav className="nav-links">
        <button className={view === 'home' ? 'on' : ''} onClick={() => setView('home')}>Home</button>
        <button className={view === 'plan' ? 'on' : ''} onClick={() => setView('plan')}>Plan</button>
        <button className={view === 'trip' ? 'on' : ''} onClick={() => setView('trip')}>My trip</button>
        <button className={view === 'stays' ? 'on' : ''} onClick={() => setView('stays')}>Stays</button>
        <button className={view === 'chat' ? 'on' : ''} onClick={() => setView('chat')}>Ask Otto</button>
      </nav>
      <Account goChat={() => setView('chat')} onLogout={onLogout} />
      <button className="btn btn-dark sm" onClick={() => setView('plan')}>Plan a trip</button>
    </header>
  )
}

// Shown once, when someone opens the app logged out: sign up / log in, or continue as a guest.
function Welcome({ onDone }) {
  const { user, setUser } = useTrip()
  if (user) return null
  return <AuthModal gate onClose={onDone} onDone={(u) => { setUser(u); onDone() }} />
}

function App() {
  const [view, setViewRaw] = useState(location.hash.slice(1) || 'home')
  const [place, setPlace] = useState(null)
  // First visit: ask them to sign up (or log in) before the landing page.
  const [welcomed, setWelcomed] = useState(() => !!localStorage.getItem('otto.welcomed'))
  const welcome = () => { localStorage.setItem('otto.welcomed', '1'); setWelcomed(true) }
  const setView = (v) => { location.hash = v; setViewRaw(v); window.scrollTo(0, 0) }
  return (
    <TripProvider>
    <div className={'app view-' + view}>
      {!welcomed && <Welcome onDone={welcome} />}
      <Nav view={view} setView={setView} onLogout={() => { localStorage.removeItem('otto.welcomed'); setWelcomed(false); setView('home') }} />
      {view === 'home' && <Landing onLaunch={(p) => { setPlace(p); setView('plan') }} />}
      {view === 'plan' && <Planner place={place} goChat={() => setView('chat')} />}
      {view === 'stays' && <main className="page"><StaySearch goChat={() => setView('chat')} goPlan={() => setView('plan')} /></main>}
      {view === 'chat' && <Chat goPlan={() => setView('plan')} goTrip={() => setView('trip')} />}
      {view === 'trip' && <TripView goChat={() => setView('chat')} goPlan={() => setView('plan')} />}
    </div>
    </TripProvider>
  )
}

export default App
