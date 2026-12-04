
import { Link } from 'react-router-dom'
import Globe from '../components/Globe'
import './Home.css'

function Home() {
  return (
    <main className="home-page">

      <nav className="home-nav">
        <Link to="/" className="brand">
          OttoPilot<span>.</span>
        </Link>

        <div className="nav-links">
          <Link to="/">Home</Link>
          <Link to="/stays">Stays</Link>
        </div>
      </nav>

      <Globe />

    </main>
  )
}

export default Home
