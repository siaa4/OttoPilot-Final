import { useRef, useState } from 'react'
import './DateInput.css'

// Plain text date box (MM/DD/YYYY) so typing and backspace work like any text field,
// plus a calendar button that opens the browser's date picker.
// `onChange(iso)` gets 'YYYY-MM-DD' when the date is complete and valid, '' otherwise.
const toIso = (txt) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt)
  if (!m) return ''
  const [, mm, dd, yyyy] = m
  const d = new Date(`${yyyy}-${mm}-${dd}T00:00:00`)
  return d.getMonth() + 1 === +mm && d.getDate() === +dd ? `${yyyy}-${mm}-${dd}` : ''
}
const fromIso = (iso) => (iso ? `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}` : '')

function format(raw) {
  const d = raw.replace(/\D/g, '').slice(0, 8)
  if (d.length <= 2) return d
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`
}

function DateInput({ onChange, min, placeholder = 'MM/DD/YYYY', className = '', ...rest }) {
  const [txt, setTxt] = useState('')
  const [err, setErr] = useState('')
  const picker = useRef(null)

  function update(next) {
    setTxt(next)
    const iso = toIso(next)
    const tooEarly = iso && min && iso < min
    setErr(next.length === 10 && (!iso || tooEarly) ? (tooEarly ? 'Pick a later date' : 'Not a real date') : '')
    onChange(iso && !tooEarly ? iso : '')
  }

  return (
    <div className={'date-in ' + className}>
      <input
        {...rest}
        inputMode="numeric"
        placeholder={placeholder}
        value={txt}
        // Only reformat when typing forward; deleting just removes characters.
        onChange={(e) => {
          const v = e.target.value
          update(v.length < txt.length ? v.replace(/[^\d/]/g, '') : format(v))
        }}
        aria-invalid={!!err}
        title={err || undefined}
        required
      />
      <button type="button" className="date-cal" aria-label="Open calendar"
        onClick={() => picker.current?.showPicker?.()}>📅</button>
      <input ref={picker} type="date" tabIndex={-1} aria-hidden="true" className="date-native"
        min={min} value={toIso(txt)} onChange={(e) => update(fromIso(e.target.value))} />
      {err && <small className="date-err">{err}</small>}
    </div>
  )
}

export default DateInput
