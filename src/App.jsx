import { useState } from 'react'
import StaySearch from './components/StaySearch'
import Chat from './components/Chat'
import './App.css'

function Nav({ view, setView }) {
  return (
    <header className="nav">
      <button className="logo" onClick={() => setView('home')}>
        <span className="logo-mark">✈</span> OttoPilot
      </button>
      <nav className="nav-links">
        <button className={view === 'home' ? 'on' : ''} onClick={() => setView('home')}>Home</button>
        <button className={view === 'stays' ? 'on' : ''} onClick={() => setView('stays')}>Stays</button>
        <button className={view === 'chat' ? 'on' : ''} onClick={() => setView('chat')}>Ask Otto</button>
      </nav>
      <button className="btn btn-dark sm" onClick={() => setView('chat')}>Plan a trip</button>
    </header>
  )
}

const features = [
  { n: '01', t: 'Two budgets, not one', d: 'Otto tracks your money and your energy. A hike costs more than a garden walk, so no day leaves you wiped out.' },
  { n: '02', t: 'Your flight shapes the trip', d: 'Land at 9pm? Day 1 is a soft landing. Early flight home? The last day stays clear.' },
  { n: '03', t: 'Re-plan in one sentence', d: '"Make Day 3 chill." Otto rebuilds that day and leaves every other day alone.' },
]

function Home({ setView }) {
  return (
    <main>
      <section className="hero">
        <div className="hero-copy">
          <span className="pill">AI travel agent · built for real people</span>
          <h1>Trips that fit your budget <em>and</em> your energy.</h1>
          <p>Tell Otto where you want to go. It finds flights, books stays, and builds a day-by-day plan you'll actually enjoy.</p>
          <div className="cta-row">
            <button className="btn btn-accent" onClick={() => setView('chat')}>Start planning →</button>
            <button className="btn btn-ghost" onClick={() => setView('stays')}>Search stays</button>
          </div>
          <div className="trust">
            <div><strong>3 min</strong><span>to a full itinerary</span></div>
            <div><strong>$0</strong><span>planning fees</span></div>
            <div><strong>24/7</strong><span>re-planning on the go</span></div>
          </div>
        </div>
        <div className="hero-card">
          <div className="mock-head"><span>Lisbon · 4 days</span><span className="tag">Balanced</span></div>
          {[
            ['Day 1', 'Evening arrival · Alfama dinner', 30],
            ['Day 2', 'Belém + tram 28', 75],
            ['Day 3', 'Sintra day trip', 90],
            ['Day 4', 'Slow morning · LX Factory', 40],
          ].map(([d, t, e]) => (
            <div className="mock-day" key={d}>
              <div><b>{d}</b><span>{t}</span></div>
              <div className="energy"><i style={{ width: e + '%' }} /></div>
            </div>
          ))}
          <div className="mock-foot"><span>Budget used</span><b>$1,240 / $1,500</b></div>
        </div>
      </section>

      <section className="features">
        <h2>Why OttoPilot is different</h2>
        <div className="grid">
          {features.map((f) => (
            <article className="feature" key={f.n}>
              <span className="num">{f.n}</span>
              <h3>{f.t}</h3>
              <p>{f.d}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="band">
        <div>
          <h2>Ready when you are.</h2>
          <p>Ask Otto anything, from "cheap weekend in Miami" to "two chill weeks in Japan."</p>
        </div>
        <button className="btn btn-accent" onClick={() => setView('chat')}>Chat with Otto →</button>
      </section>

      <footer className="footer">© {new Date().getFullYear()} OttoPilot</footer>
    </main>
  )
}

function App() {
  const [view, setViewRaw] = useState(location.hash.slice(1) || 'home')
  const setView = (v) => { location.hash = v; setViewRaw(v); window.scrollTo(0, 0) }
  return (
    <div className={'app view-' + view}>
      <Nav view={view} setView={setView} />
      {view === 'home' && <Home setView={setView} />}
      {view === 'stays' && <main className="page"><StaySearch /></main>}
      {view === 'chat' && <Chat />}
    </div>
  )
}

export default App
