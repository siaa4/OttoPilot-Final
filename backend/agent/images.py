"""Free photos for itinerary items from Wikipedia/Wikimedia (no key).

Polite by design (Wikimedia rate-limits hard): results are cached on disk so each place is looked up once,
lookups run one at a time, and after a 429 we back off for a minute instead of retrying."""
import json
from concurrent.futures import ThreadPoolExecutor
import os
import re
import threading
import time

import requests

from agent.state import DIR

_API = "https://en.wikipedia.org/w/api.php"
_HEADERS = {"User-Agent": "OttoPilot/0.1 (student travel-planner project; low volume)"}
_FILE = os.path.join(DIR, "images.json")
_lock = threading.Lock()
_cooldown_until = 0.0

try:
    with open(_FILE) as f:
        _cache: dict[str, str | None] = json.load(f)
except (FileNotFoundError, ValueError):
    _cache = {}


def _save():
    os.makedirs(DIR, exist_ok=True)
    with open(_FILE, "w") as f:
        json.dump(_cache, f)


_STOP = {"the", "a", "of", "de", "do", "da", "dos", "das", "and", "e", "la", "le", "el", "in", "at", "lisboa", "lisbon"}


def _words(text: str) -> set:
    return {w for w in re.findall(r"[a-z0-9à-ÿ]+", text.lower()) if len(w) > 2 and w not in _STOP}


def _matches(name: str, title: str) -> bool:
    """Only use a photo whose article is about this place. 'Cervejaria O Frade' must not get 'Time Out Market'."""
    want, got = _words(name), _words(title)
    return bool(want) and len(want & got) >= max(1, (len(want) + 1) // 2)


def _lookup(query: str, name: str | None = None):
    """Returns a URL, None (no photo exists), or 'busy' (rate-limited / network trouble: try later)."""
    global _cooldown_until
    if time.time() < _cooldown_until:
        return "busy"
    try:
        r = requests.get(_API, headers=_HEADERS, timeout=6, params={
            "action": "query", "format": "json", "generator": "search", "gsrsearch": query, "gsrlimit": 3,
            "prop": "pageimages", "piprop": "thumbnail", "pithumbsize": 640,
        })
        if r.status_code == 429:
            _cooldown_until = time.time() + 60
            return "busy"
        pages = sorted((r.json().get("query") or {}).get("pages", {}).values(), key=lambda p: p.get("index", 99))
        for p in pages:
            if p.get("thumbnail", {}).get("source") and (name is None or _matches(name, p.get("title", ""))):
                return p["thumbnail"]["source"]
        return None
    except (requests.RequestException, ValueError):
        return "busy"


def _clean(name: str) -> str:
    """'Pousada de Lisboa (or similar boutique)' -> 'Pousada de Lisboa'"""
    name = re.sub(r"\(.*?\)", "", name)
    name = re.split(r"\s+(?:or|/|-|–|—)\s+|,", name, maxsplit=1)[0]
    return name.strip() or name


def photo(name: str, city: str) -> str | None:
    name = _clean(name)
    key = f"v3|{name}|{city}".lower()  # v2: photos must match the place (old cache had look-alikes)
    with _lock:
        if key in _cache:
            return _cache[key]
    # Network lookups happen outside the lock so many photos can load at once.
    url = None
    for q in (f"{name} {city}",):  # the place itself only: a wrong photo is worse than none
        ckey = f"{q}|".lower() if q == city else None
        with _lock:
            cached = ckey and ckey in _cache
            url = _cache.get(ckey) if cached else None
        if not cached:
            url = _lookup(q, name)
            if url == "busy":
                return None  # don't cache; next refresh tries again
            if ckey:
                with _lock:
                    _cache[ckey] = url
        if url:
            break
    if not url:
        # No matching Wikipedia article (most restaurants, bars, small spots): use the place's own photo
        # from its Google Maps listing, if Maps found this exact place.
        from agent import placeinfo
        info = placeinfo.lookup(name, city)
        if info is None:
            return None  # Maps didn't answer (slow / no key): don't save "no photo", try again next time
        if info.get("photo") and _matches(name, info.get("title", "")):
            url = info["photo"]
    with _lock:
        _cache[key] = url
        _save()
    return url


def attach(itinerary: dict) -> dict:
    """Add `image` to every non-flight item (cached after the first time)."""
    city = (itinerary.get("trip") or {}).get("city") or ""
    items = [i for d in itinerary.get("days", []) for i in d["items"] if i.get("item_type") != "flight"]
    with ThreadPoolExecutor(max_workers=8) as pool:  # fetch every photo at the same time
        for i, img in zip(items, pool.map(lambda i: photo(i["item_name"], city), items)):
            i["image"] = img
    unique(items)
    return itinerary


def unique(cards: list) -> list:
    """No photo twice: if two different places got the same picture, neither keeps it."""
    seen = {}
    for c in cards:
        if c.get("image"):
            seen.setdefault(c["image"], []).append(c)
    for img, group in seen.items():
        if len({(g.get("item_name") or g.get("name") or "").lower() for g in group}) > 1:
            for g in group:
                g["image"] = None
    return cards


def wiki_page(name: str, city: str) -> str | None:
    """The Wikipedia article about this exact place, as a "Learn more" link (None if there isn't one)."""
    name = _clean(name)
    key = f"page2|{name}|{city}".lower()
    with _lock:
        if key in _cache:
            return _cache[key]
    try:
        r = requests.get(_API, headers=_HEADERS, timeout=6, params={
            "action": "query", "format": "json", "list": "search", "srsearch": f"{name} {city}", "srlimit": 5})
        if not any(_matches(name, h.get("title", "")) for h in (r.json().get("query") or {}).get("search", [])):
            r = requests.get(_API, headers=_HEADERS, timeout=6, params={  # the city can drown out the place
                "action": "query", "format": "json", "list": "search", "srsearch": name, "srlimit": 5})
        hits = (r.json().get("query") or {}).get("search", [])
    except (requests.RequestException, ValueError):
        return None
    title = next((h["title"] for h in hits if _matches(name, h.get("title", ""))), None)
    url = f"https://en.wikipedia.org/wiki/{title.replace(' ', '_')}" if title else None
    with _lock:
        _cache[key] = url
        _save()
    return url


def real_site(url: str, name: str) -> bool:
    """A website suggested by the AI only counts if it loads and its address looks like this place."""
    if not url or not url.startswith("http"):
        return False
    from urllib.parse import urlparse
    host = urlparse(url).netloc.lower()
    if not any(w in host.replace("-", "") for w in {w.replace("-", "") for w in _words(name)}):
        return False
    try:
        r = requests.get(url, headers=_HEADERS, timeout=6, allow_redirects=True, stream=True)
        r.close()
        return r.status_code < 400
    except requests.RequestException:
        return False
