"""Coordinates for itinerary stops (map pins) via Photon / OpenStreetMap (free, no key).
Disk-cached like images.py; backs off when rate-limited."""
import json
from concurrent.futures import ThreadPoolExecutor
import os
import threading
import time

import requests

from agent.state import DIR

_FILE = os.path.join(DIR, "geo.json")
_HEADERS = {"User-Agent": "OttoPilot/0.1 (student travel-planner project; low volume)"}
_lock = threading.Lock()
_cooldown = 0.0

try:
    with open(_FILE) as f:
        _cache: dict = json.load(f)
except (FileNotFoundError, ValueError):
    _cache = {}


def _search(q, near=None):
    """[lat, lng] or None; 'busy' on rate limit / network trouble."""
    global _cooldown
    if time.time() < _cooldown:
        return "busy"
    params = [("q", q), ("limit", 1)]
    if near:
        params += [("lat", near[0]), ("lon", near[1]), ("location_bias_scale", 0.5)]
    try:
        r = requests.get("https://photon.komoot.io/api/", params=params, headers=_HEADERS, timeout=6)
        if r.status_code == 429:
            _cooldown = time.time() + 60
            return "busy"
        feats = r.json().get("features", [])
        if not feats:
            return None
        lng, lat = feats[0]["geometry"]["coordinates"]
        return [round(lat, 5), round(lng, 5)]
    except (requests.RequestException, ValueError, KeyError):
        return "busy"


def locate(name, city, near=None):
    key = f"{name}|{city}".lower()
    with _lock:
        if key in _cache:
            return _cache[key]
    # Network call outside the lock, so several places can be looked up at once.
    pt = _search(f"{name}, {city}" if name != city else city, near)
    if pt == "busy":
        return None
    with _lock:
        _cache[key] = pt
        with open(_FILE, "w") as f:
            json.dump(_cache, f)
    return pt


def pin(name, city, near=None):
    """Where a stop really is: Google Maps' own coordinates for it, else its Google Maps street address
    looked up on the map, else (last resort) a map search for the name."""
    from agent import placeinfo
    info = placeinfo.lookup(name, city) or {}
    if info and "gps" not in info:  # saved before coordinates were kept: ask Maps once more
        info = placeinfo.lookup(name, city, fresh=True) or info
    if info.get("gps"):
        return info["gps"]
    addr = info.get("address")
    if addr and addr.lower() not in (city.lower(), "portugal") and any(ch.isdigit() for ch in addr):
        pt = locate(addr, city, near)
        if pt:
            return pt
    return locate(name, city, near)


def city_center(trip):
    """The destination itself, disambiguated by country (Lisbon, Portugal, not Lisbon, Iowa)."""
    city, country = trip.get("city") or "", trip.get("country") or ""
    return locate(f"{city}, {country}" if country and country != city else city, city)


def attach(itinerary):
    trip = itinerary.get("trip") or {}
    city = trip.get("city") or ""
    center = city_center(trip)
    itinerary["center"] = center
    items = [i for d in itinerary.get("days", []) for i in d["items"] if i.get("item_type") != "flight"]
    with ThreadPoolExecutor(max_workers=8) as pool:  # look every place up at the same time
        pts = list(pool.map(lambda i: pin(i["item_name"], city, center), items))
    for i, pt in zip(items, pts):
        # Ignore matches that landed far outside the city (wrong place with the same name).
        if pt and center and (abs(pt[0] - center[0]) > 0.25 or abs(pt[1] - center[1]) > 0.25):
            pt = None
        i["lat"], i["lng"] = (pt or [None, None])
    return itinerary
