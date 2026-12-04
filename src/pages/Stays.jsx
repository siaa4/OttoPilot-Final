
import { Link } from 'react-router-dom'
import StaySearch from '../components/StaySearch'
import './Stays.css'

function Stays() {
  return (
    <main className="stays-page">

      <nav className="stays-nav">
        <Link to="/" className="brand">
          OttoPilot<span>.</span>
        </Link>

        <Link to="/" className="back-home">
          Back to Home
        </Link>
      </nav>

      <section className="stays-content">
        <StaySearch />
      </section>

    </main>
  )
}

export default Stays
