import { useEffect, useRef, useState } from 'react'
import { api } from '../trip'
import './PlaceInput.css'

// City box with a typo-tolerant dropdown ("lisbn" -> Lisbon, Portugal) and a "Did you mean…?" nudge.
// `value` is the text; `onPick(place)` fires with {city, country, label} once a real place is chosen.
function PlaceInput({ value, onChange, onPick, picked, placeholder, className = '', inputProps = {} }) {
  const [list, setList] = useState([])
  const [exact, setExact] = useState(false)
  const [open, setOpen] = useState(false)
  const [hi, setHi] = useState(0)
  const [touched, setTouched] = useState(false)
  const seq = useRef(0)

  useEffect(() => {
    if (picked || value.trim().length < 2) { setList([]); return }
    const n = ++seq.current
    const t = setTimeout(async () => {
      try {
        const r = await api(`/agent/places?q=${encodeURIComponent(value)}`)
        if (n !== seq.current) return
        setList(r.suggestions || []); setExact(r.exact); setHi(0)
      } catch { /* suggestions are optional */ }
    }, 220)
    return () => clearTimeout(t)
  }, [value, picked])

  function choose(p) {
    onPick(p)
    onChange(p.city)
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
        {...inputProps}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(e) => { onChange(e.target.value); onPick(null); setOpen(true); setTouched(false) }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => { setOpen(false); setTouched(true) }, 150)}
        onKeyDown={onKey}
        aria-invalid={!!guess}
        required
      />
      {picked && <span className="place-ok" title={picked.label}>✓</span>}
      {open && list.length > 0 && !picked && (
        <ul className="place-list" role="listbox">
          {list.map((p, i) => (
            <li key={p.label} role="option" aria-selected={i === hi}
              className={i === hi ? 'on' : ''} onMouseDown={() => choose(p)} onMouseEnter={() => setHi(i)}>
              <b>{p.city}</b><span>{p.label.replace(p.city + ', ', '')}</span>
            </li>
          ))}
        </ul>
      )}
      {guess && (
        <button type="button" className="place-guess" onClick={() => choose(guess)}>
          {exact ? 'Which one? ' : 'Did you mean '}<b>{guess.label}</b>?
        </button>
      )}
    </div>
  )
}

export default PlaceInput
