import { useEffect, useMemo, useState } from 'react'
import { airportLabel, loadAirports, searchAirports } from '../airports'
import './PlaceInput.css'

// Airport box: suggestions update on every keystroke, by code (JFK), city (new yrok) or airport name.
// `onPick(airport)` fires with {code, name, city, country} once a real airport is chosen.
function PlaceInput({ value, onChange, onPick, picked, placeholder, className = '' }) {
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const [touched, setTouched] = useState(false)

  useEffect(() => { loadAirports().then(() => setReady(true)) }, [])

  const list = useMemo(() => (ready && !picked ? searchAirports(value) : []), [ready, value, picked])

  function choose(a) {
    onPick(a)
    onChange(`${a.city || a.name} (${a.code})`)
    setOpen(false)
  }

  function onKey(e) {
    if (!open || !list.length) return
    if (e.key === 'ArrowDown') { e.preventDefault(); setHi((h) => (h + 1) % list.length) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setHi((h) => (h - 1 + list.length) % list.length) }
    if (e.key === 'Enter') { e.preventDefault(); choose(list[hi]) }
    if (e.key === 'Escape') setOpen(false)
  }

  const guess = !picked && touched && !open && list.length > 0 ? list[0] : null

  return (
    <div className={'place ' + className}>
      <input
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); onPick(null); setOpen(true); setTouched(false); setHi(0) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => { setOpen(false); setTouched(true) }, 120)}
        onKeyDown={onKey}
        aria-invalid={!!guess}
        required
      />
      {picked && <span className="place-ok" title={picked.name}>✓</span>}
      {open && list.length > 0 && (
        <ul className="place-list" role="listbox">
          {list.map((a, i) => (
            <li key={a.code} role="option" aria-selected={i === hi}
              className={i === hi ? 'on' : ''} onMouseDown={() => choose(a)} onMouseEnter={() => setHi(i)}>
              <span className="place-code">{a.code}</span>
              <span className="place-text"><b>{airportLabel(a)}</b><small>{a.name}</small></span>
            </li>
          ))}
        </ul>
      )}
      {guess && (
        <button type="button" className="place-guess" onClick={() => choose(guess)}
          title={`Did you mean ${airportLabel(guess)} (${guess.code})?`}>
          Did you mean <b>{guess.code}</b>?
        </button>
      )}
    </div>
  )
}

export default PlaceInput
