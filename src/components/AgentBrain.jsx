import { useEffect, useMemo, useState } from 'react'
import { api } from '../trip'

// The agent's real logged steps drawn as a left-to-right graph (input → understand → tools → check → output).
// Nodes light up in the order Otto used them; click one to see the steps behind it.
const NODES = [
  { id: 'request', label: 'Request', col: 0, row: 1.5 },
  { id: 'intent', label: 'Intent', col: 1, row: 1 },
  { id: 'constraints', label: 'Constraints', col: 1, row: 2 },
  { id: 'flights', label: 'Flights', col: 2, row: 0 },
  { id: 'stays', label: 'Stays', col: 2, row: 1 },
  { id: 'activities', label: 'Activities', col: 2, row: 2 },
  { id: 'food', label: 'Food', col: 2, row: 3 },
  { id: 'weather', label: 'Weather', col: 2, row: 4 },
  { id: 'budget', label: 'Budget check', col: 3, row: 1 },
  { id: 'route', label: 'Day planner', col: 3, row: 2.5 },
  { id: 'itinerary', label: 'Itinerary', col: 4, row: 1.75 },
]
const EDGES = [['request', 'intent'], ['request', 'constraints'],
  ...['flights', 'stays', 'activities', 'food', 'weather'].flatMap((t) => [['intent', t], ['constraints', t], [t, 'budget'], [t, 'route']]),
  ['budget', 'itinerary'], ['route', 'itinerary']]
const STAGES = ['Input', 'Understand', 'Tools', 'Check + plan', 'Output']

function nodeFor(step) {
  const t = `${step.label} ${step.detail}`.toLowerCase()
  if (/flight/.test(t)) return 'flights'
  if (/weather|rain|sunny|forecast/.test(t)) return 'weather'
  if (/hotel|stay|room|hostel/.test(t)) return 'stays'
  if (/restaurant|food|dinner|lunch|breakfast|market|caf|tapas/.test(t)) return 'food'
  if (/budget|left|saving|money|cost|\$/.test(t) && !/added/.test(t)) return 'budget'
  if (/added|rejected|activity|museum|tour|walk/.test(t)) return 'activities'
  if (/saved your answers|answers|prefs/.test(t)) return 'constraints'
  if (/day|energy|cleared|removed|pace/.test(t)) return 'route'
  if (/read the trip|starting|plan/.test(t)) return 'intent'
  return 'intent'
}

const X = (c) => 70 + c * 190, Y = (r) => 50 + r * 78

function AgentBrain({ tripId }) {
  const [steps, setSteps] = useState([])
  const [shown, setShown] = useState(0)
  const [pick, setPick] = useState(null)

  useEffect(() => {
    let live = true
    const load = () => api(`/agent/trips/${tripId}/steps?after=0`).then((s) => live && setSteps(s)).catch(() => {})
    load()
    const t = setInterval(load, 3000)
    return () => { live = false; clearInterval(t) }
  }, [tripId])

  // replay: light up one more step every 120ms
  useEffect(() => {
    if (shown >= steps.length) return
    const t = setTimeout(() => setShown((n) => n + 1), 120)
    return () => clearTimeout(t)
  }, [shown, steps.length])

  const tagged = useMemo(() => steps.map((s) => ({ ...s, node: nodeFor(s) })), [steps])
  const active = new Set(['request', ...tagged.slice(0, shown).map((s) => s.node)])
  if (shown >= steps.length && steps.length) active.add('itinerary')
  const last = tagged[shown - 1]?.node
  const count = (id) => tagged.filter((s) => s.node === id).length
  const detail = pick ? tagged.filter((s) => s.node === pick) : []

  return (
    <div className="brain">
      <div className="brain-head">
        <p>Each node is a stage of Otto's work. Lit nodes are ones it actually used for this trip ({steps.length} logged steps).</p>
        <button className="btn btn-ghost sm" onClick={() => setShown(0)}>Replay</button>
      </div>
      <svg viewBox="0 0 900 440" className="brain-svg">
        {STAGES.map((s, i) => <text key={s} x={X(i)} y="22" textAnchor="middle" className="brain-stage">{s.toUpperCase()}</text>)}
        {EDGES.map(([a, b]) => {
          const A = NODES.find((n) => n.id === a), B = NODES.find((n) => n.id === b)
          const on = active.has(a) && active.has(b)
          return <path key={a + b} d={`M${X(A.col) + 52} ${Y(A.row)} C ${X(A.col) + 110} ${Y(A.row)}, ${X(B.col) - 110} ${Y(B.row)}, ${X(B.col) - 52} ${Y(B.row)}`}
            className={'brain-edge' + (on ? ' on' : '')} />
        })}
        {NODES.map((n) => (
          <g key={n.id} className={'brain-node' + (active.has(n.id) ? ' on' : '') + (last === n.id ? ' now' : '') + (pick === n.id ? ' pick' : '')}
            transform={`translate(${X(n.col)} ${Y(n.row)})`} onClick={() => setPick(pick === n.id ? null : n.id)}>
            <rect x="-52" y="-20" width="104" height="40" rx="20" />
            <text textAnchor="middle" y="5">{n.label}</text>
            {count(n.id) > 0 && <><circle cx="48" cy="-16" r="10" /><text className="brain-count" x="48" y="-12" textAnchor="middle">{count(n.id)}</text></>}
          </g>
        ))}
      </svg>
      {pick && (
        <div className="brain-detail">
          <h4>{NODES.find((n) => n.id === pick).label}</h4>
          {detail.length ? detail.map((s) => (
            <div key={s.step_number} className="pl-step"><b>{s.label}</b><span>{s.detail}</span></div>
          )) : <p className="pl-muted">Otto didn't need this stage for this trip.</p>}
        </div>
      )}
    </div>
  )
}

export default AgentBrain
