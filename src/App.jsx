import { useState } from 'react'
import StaySearch from './components/StaySearch'
import Chat from './components/Chat'
import Planner from './components/Planner'
import Landing from './components/Landing'
import TripView from './components/TripView'
import Account from './components/Account'
import { TripProvider } from './trip'
import { loadAirports } from './airports'

// Warm the airport list in the background so the From/To dropdowns are instant.
setTimeout(loadAirports, 1500)
import './App.css'

function Nav({ view, setView }) {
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
      <Account goTrip={() => setView('trip')} />
      <button className="btn btn-dark sm" onClick={() => setView('plan')}>Plan a trip</button>
    </header>
  )
}

function App() {
  const [view, setViewRaw] = useState(location.hash.slice(1) || 'home')
  const [place, setPlace] = useState(null)
  const setView = (v) => { location.hash = v; setViewRaw(v); window.scrollTo(0, 0) }
  return (
    <TripProvider>
    <div className={'app view-' + view}>
      <Nav view={view} setView={setView} />
      {view === 'home' && <Landing onLaunch={(p) => { setPlace(p); setView('plan') }} />}
      {view === 'plan' && <Planner place={place} goChat={() => setView('chat')} goTrip={() => setView('trip')} />}
      {view === 'stays' && <main className="page"><StaySearch goChat={() => setView('chat')} goPlan={() => setView('plan')} /></main>}
      {view === 'chat' && <Chat goPlan={() => setView('plan')} goTrip={() => setView('trip')} />}
      {view === 'trip' && <TripView goChat={() => setView('chat')} goPlan={() => setView('plan')} />}
    </div>
    </TripProvider>
  )
}

export default App
