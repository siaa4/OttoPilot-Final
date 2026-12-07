// Instant, typo-tolerant airport search in the browser (no network per keystroke).
// Data: OurAirports (public domain), medium + large airports with scheduled service.
// Row: [code, name, city, country, isLarge, keywords]

let DATA = null
let loading = null

export function loadAirports() {
  if (DATA) return Promise.resolve(DATA)
  loading ??= import('./data/airports.json').then((m) => {
    DATA = m.default.map(([code, name, city, country, large, kw]) => ({
      code, name, city: (city || '').replace(/\s*\(.*\)\s*/, '').split(' / ')[0], country, large: !!large,
      nCity: norm(city), nName: norm(name), nKw: norm(kw),
    }))
    return DATA
  })
  return loading
}

const norm = (s) => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

// Edit distance capped at `max` (returns max+1 when it's further).
function dist(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      best = Math.min(best, cur[j])
    }
    if (best > max) return max + 1
    prev = cur
  }
  return prev[b.length]
}

const common = (a, b) => { let i = 0; while (i < a.length && a[i] === b[i]) i++; return i }

export function searchAirports(q, limit = 7) {
  if (!DATA) return []
  const nq = norm(q)
  if (nq.length < 2) return []
  const tol = nq.length >= 6 ? 2 : nq.length >= 4 ? 1 : 0
  const scored = []
  for (const a of DATA) {
    let s = 0
    if (nq.length === 3 && a.code.toLowerCase() === nq) s = 1000
    else if (a.nCity.startsWith(nq)) s = 600
    else if (a.nName.startsWith(nq) || a.nName.includes(' ' + nq)) s = 400
    else if (a.nKw && (a.nKw.startsWith(nq) || a.nKw.includes(' ' + nq) || a.nKw.includes(',' + nq))) s = 350
    else if (nq.length >= 4 && (a.nCity.includes(nq) || a.nName.includes(nq))) s = 200
    else if (tol) {
      // typo: compare against the start of the city name and of the airport name
      const d = Math.min(dist(nq, a.nCity.slice(0, nq.length), tol), dist(nq, a.nCity, tol),
        dist(nq, a.nName.slice(0, nq.length), tol))
      if (d <= tol) s = 150 - d * 40 + common(nq, a.nCity) * 4
    }
    if (s) scored.push([s + (a.large ? 60 : 0), a])
  }
  scored.sort((x, y) => y[0] - x[0])
  // If something matched for real, drop the typo guesses so they don't clutter the list.
  const strong = scored.length && scored[0][0] >= 260
  return (strong ? scored.filter(([s]) => s >= 200) : scored).slice(0, limit).map(([, a]) => a)
}

export const airportLabel = (a) => `${a.city || a.name}, ${a.country}`
