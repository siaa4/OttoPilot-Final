"""Place suggestions for the From / To boxes, tolerant of typos ("lisbn", "new yrok", "tokio").

1. Fuzzy match against popular travel cities (instant, catches common misspellings).
2. Photon / OpenStreetMap search (free, no key) for everything else.
"""
import difflib
import unicodedata

import requests

POPULAR = [
    ("New York", "United States"), ("Los Angeles", "United States"), ("Chicago", "United States"),
    ("Miami", "United States"), ("San Francisco", "United States"), ("Las Vegas", "United States"),
    ("Boston", "United States"), ("Washington", "United States"), ("Seattle", "United States"),
    ("Atlanta", "United States"), ("Houston", "United States"), ("Dallas", "United States"),
    ("Austin", "United States"), ("New Orleans", "United States"), ("Orlando", "United States"),
    ("Nashville", "United States"), ("Denver", "United States"), ("Philadelphia", "United States"),
    ("San Diego", "United States"), ("Honolulu", "United States"), ("Toronto", "Canada"),
    ("Vancouver", "Canada"), ("Montreal", "Canada"), ("Mexico City", "Mexico"), ("Cancun", "Mexico"),
    ("Tulum", "Mexico"), ("Havana", "Cuba"), ("San Juan", "Puerto Rico"), ("Punta Cana", "Dominican Republic"),
    ("Bogota", "Colombia"), ("Medellin", "Colombia"), ("Cartagena", "Colombia"), ("Lima", "Peru"),
    ("Cusco", "Peru"), ("Buenos Aires", "Argentina"), ("Rio de Janeiro", "Brazil"), ("Sao Paulo", "Brazil"),
    ("Santiago", "Chile"), ("London", "United Kingdom"), ("Edinburgh", "United Kingdom"),
    ("Dublin", "Ireland"), ("Paris", "France"), ("Nice", "France"), ("Lyon", "France"),
    ("Amsterdam", "Netherlands"), ("Brussels", "Belgium"), ("Berlin", "Germany"), ("Munich", "Germany"),
    ("Prague", "Czechia"), ("Vienna", "Austria"), ("Budapest", "Hungary"), ("Zurich", "Switzerland"),
    ("Geneva", "Switzerland"), ("Rome", "Italy"), ("Milan", "Italy"), ("Florence", "Italy"),
    ("Venice", "Italy"), ("Naples", "Italy"), ("Madrid", "Spain"), ("Barcelona", "Spain"),
    ("Seville", "Spain"), ("Ibiza", "Spain"), ("Lisbon", "Portugal"), ("Porto", "Portugal"),
    ("Athens", "Greece"), ("Santorini", "Greece"), ("Mykonos", "Greece"), ("Istanbul", "Turkey"),
    ("Copenhagen", "Denmark"), ("Stockholm", "Sweden"), ("Oslo", "Norway"), ("Helsinki", "Finland"),
    ("Reykjavik", "Iceland"), ("Warsaw", "Poland"), ("Krakow", "Poland"), ("Dubrovnik", "Croatia"),
    ("Split", "Croatia"), ("Marrakech", "Morocco"), ("Cairo", "Egypt"), ("Cape Town", "South Africa"),
    ("Johannesburg", "South Africa"), ("Nairobi", "Kenya"), ("Zanzibar", "Tanzania"), ("Lagos", "Nigeria"),
    ("Accra", "Ghana"), ("Dakar", "Senegal"), ("Dubai", "United Arab Emirates"), ("Abu Dhabi", "United Arab Emirates"),
    ("Doha", "Qatar"), ("Tel Aviv", "Israel"), ("Tokyo", "Japan"), ("Kyoto", "Japan"), ("Osaka", "Japan"),
    ("Seoul", "South Korea"), ("Busan", "South Korea"), ("Beijing", "China"), ("Shanghai", "China"),
    ("Hong Kong", "China"), ("Taipei", "Taiwan"), ("Bangkok", "Thailand"), ("Phuket", "Thailand"),
    ("Chiang Mai", "Thailand"), ("Singapore", "Singapore"), ("Kuala Lumpur", "Malaysia"),
    ("Bali", "Indonesia"), ("Jakarta", "Indonesia"), ("Manila", "Philippines"), ("Hanoi", "Vietnam"),
    ("Ho Chi Minh City", "Vietnam"), ("Siem Reap", "Cambodia"), ("Delhi", "India"), ("Mumbai", "India"),
    ("Goa", "India"), ("Kathmandu", "Nepal"), ("Maldives", "Maldives"), ("Sydney", "Australia"),
    ("Melbourne", "Australia"), ("Auckland", "New Zealand"), ("Queenstown", "New Zealand"),
]


def _norm(s: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFKD", s.lower()) if not unicodedata.combining(c)).strip()


_BY_NORM = {_norm(c): (c, k) for c, k in POPULAR}


def _fuzzy(q: str, n: int = 4):
    nq = _norm(q)
    # prefix hits first ("san" -> San Francisco, San Diego…), then typo-close matches
    hits = [k for k in _BY_NORM if k.startswith(nq)]
    hits += [k for k in difflib.get_close_matches(nq, list(_BY_NORM), n=n, cutoff=0.6) if k not in hits]
    return [_BY_NORM[k] for k in hits[:n]]


def _photon(q: str, n: int = 6):
    try:
        r = requests.get("https://photon.komoot.io/api/", timeout=5,
                         headers={"User-Agent": "OttoPilot/0.1 (travel planner demo)"},
                         params=[("q", q), ("limit", n), ("lang", "en"), ("osm_tag", "place:city"),
                                 ("osm_tag", "place:town"), ("osm_tag", "place:island"), ("osm_tag", "place:country")])
        out = []
        for f in r.json().get("features", []):
            p = f["properties"]
            out.append((p.get("name"), p.get("state"), p.get("country")))
        return out
    except (requests.RequestException, ValueError, KeyError):
        return []


def suggest(q: str) -> dict:
    q = (q or "").strip()
    if len(q) < 2:
        return []
    seen, out = set(), []

    def add(city, region, country):
        if not city:
            return
        key = (_norm(city), _norm(country or ""))
        if key in seen:
            return
        seen.add(key)
        label = ", ".join(x for x in (city, region, country) if x and x != city)
        out.append({"city": city, "country": country or "", "label": f"{city}, {label}" if label else city})

    for city, country in _fuzzy(q):
        add(city, None, country)
    for city, region, country in _photon(q):
        add(city, region, country)
    exact = bool(out) and _norm(out[0]["city"]) == _norm(q)
    return {"exact": exact, "suggestions": out[:6]}
