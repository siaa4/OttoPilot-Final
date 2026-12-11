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


def _lookup(query: str):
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
            if p.get("thumbnail", {}).get("source"):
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
    key = f"{name}|{city}".lower()
    with _lock:
        if key in _cache:
            return _cache[key]
    # Network lookups happen outside the lock so many photos can load at once.
    url = None
    for q in (f"{name} {city}", city):  # the place itself, then the city so a card is never blank
        ckey = f"{q}|".lower() if q == city else None
        with _lock:
            cached = ckey and ckey in _cache
            url = _cache.get(ckey) if cached else None
        if not cached:
            url = _lookup(q)
            if url == "busy":
                return None  # don't cache; next refresh tries again
            if ckey:
                with _lock:
                    _cache[ckey] = url
        if url:
            break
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
    return itinerary
