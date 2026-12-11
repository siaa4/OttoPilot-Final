"""Exact details for one place (Google Maps via SerpAPI): official website, the place's own Maps page,
address, rating, hours, phone, booking link. Looked up when someone opens a place; cached on disk after."""
import json
import os
import threading
from urllib.parse import quote

import requests

from agent.state import DIR

_FILE = os.path.join(DIR, "placeinfo.json")
_lock = threading.Lock()
try:
    with open(_FILE) as f:
        _cache = json.load(f)
except (OSError, ValueError):
    _cache = {}


def closed(info) -> bool:
    """Google Maps says this place is permanently or temporarily closed."""
    if not info:
        return False
    return bool(info.get("permanently_closed")) or "closed" in str(info.get("business_status") or "").lower() or \
        any(w in str(info.get("open_state") or "").lower() for w in ("permanently closed", "temporarily closed"))


def fake(name, info) -> bool:
    """Google Maps answered but has no place by this name (the AI made it up, or it's long gone)."""
    from agent import images
    return info is not None and not (info and images._words(name) & images._words(info.get("title", "")))


def keep(name, info) -> bool:
    """Show this place only if Maps knows it and it isn't closed. If Maps didn't answer, give it the benefit of the doubt."""
    return not closed(info) and not fake(name, info)


def links(name, city, site=None):
    """Real links for a place: its Google Maps record (official site, booking), else the AI's suggested site if it
    really loads and matches the name, plus its Wikipedia article. Maps is only the last resort."""
    from agent import images
    info = dict(lookup(name, city) or {})
    if not info.get("website") and site and images.real_site(site, name):
        info["website"] = site
    info["wiki"] = images.wiki_page(name, city)
    return info


def lookup(name, city, fresh=False):
    key = f"{name}|{city}".lower()
    with _lock:
        if key in _cache and not fresh:
            return _cache[key]
    k = os.environ.get("SERPAPI_KEY", "").strip()
    if not k:
        return None
    try:
        r = requests.get("https://serpapi.com/search.json", timeout=20, params={
            "engine": "google_maps", "type": "search", "q": f"{name}, {city}", "hl": "en", "api_key": k})
        r.raise_for_status()
        d = r.json()
    except Exception as e:
        print(f"[placeinfo] lookup failed for {name}: {e}")
        return None
    p = d.get("place_results") or (d.get("local_results") or [None])[0]
    if not p:
        with _lock:  # Maps answered but has no such place: remember that, so we don't pay to ask again
            _cache[key] = {}
            with open(_FILE, "w") as f:
                json.dump(_cache, f)
        return {}
    pid = p.get("place_id")
    title = p.get("title") or name
    maps = (f"https://www.google.com/maps/search/?api=1&query={quote(title)}&query_place_id={pid}" if pid
            else f"https://www.google.com/maps/search/?api=1&query={quote(title + ', ' + city)}")
    book = None
    for key_ in ("reservations", "order_online", "tickets"):
        v = p.get(key_)
        if isinstance(v, list) and v and isinstance(v[0], dict):
            book = v[0].get("link")
        elif isinstance(v, str):
            book = v
        if book:
            break
    hours = p.get("hours")
    if isinstance(hours, list):  # [{"monday": "9 AM–5 PM"}, …] -> "Mon 9 AM–5 PM · …"
        hours = " · ".join(f"{list(h)[0][:3].title()} {list(h.values())[0]}" for h in hours[:7] if isinstance(h, dict))
    info = {"title": title, "website": p.get("website"), "maps": maps, "book": book,
            "address": p.get("address"), "rating": p.get("rating"), "reviews": p.get("reviews"),
            "type": p.get("type"), "phone": p.get("phone"),
            "hours": hours if isinstance(hours, str) else (p.get("operating_hours") and None),
            "open_state": p.get("open_state"), "photo": p.get("thumbnail"), "price": p.get("price"),
            "permanently_closed": bool(p.get("permanently_closed")), "business_status": p.get("business_status"),
            "gps": [p["gps_coordinates"]["latitude"], p["gps_coordinates"]["longitude"]]
            if isinstance(p.get("gps_coordinates"), dict) and "latitude" in p["gps_coordinates"] else None}
    with _lock:
        _cache[key] = info
        with open(_FILE, "w") as f:
            json.dump(_cache, f)
    return info
