
import { BrowserRouter, Routes, Route } from 'react-router-dom'
import Home from './pages/Home'
import Stays from './pages/Stays'
import './App.css'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/stays" element={<Stays />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
