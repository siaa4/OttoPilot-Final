"""Flight search.

Uses SerpAPI's Google Flights engine when SERPAPI_KEY is set; otherwise falls back to
a deterministic mock so demos never die on a rate limit. Same route + date always
gives the same mock options, so the UI and tests are stable.

Each option also gets a `trip_shape` hint: how the flight times shape the first and
last day (red-eye arrival = gentle Day 1, early departure = no plans on the last day).
The itinerary builder uses that instead of pretending every day is a full day.
"""
import hashlib
import os
import random
from datetime import datetime, timedelta

import requests

AIRLINES = ["TAP Air Portugal", "Delta", "United", "JetBlue", "Air France", "Iberia", "Lufthansa", "KLM"]


def _shape(arrive: datetime, ret_depart: datetime) -> dict:
    if arrive.hour >= 17 or arrive.hour < 6:
        first = "evening-only"      # land late: dinner near the hotel, nothing else
    elif arrive.hour >= 12:
        first = "half-day"
    else:
        first = "full-day"
    last = "none" if ret_depart.hour < 13 else "morning-only"
    return {"first_day": first, "last_day": last}


def _mock(origin, destination, start_date, end_date, max_price=None):
    seed = int(hashlib.md5(f"{origin}{destination}{start_date}".encode()).hexdigest()[:8], 16)
    rng = random.Random(seed)
    out_day = datetime.fromisoformat(str(start_date))
    back_day = datetime.fromisoformat(str(end_date))
    options = []
    for i in range(5):
        dep = out_day.replace(hour=rng.choice([6, 9, 13, 18, 21, 22]), minute=rng.choice([0, 15, 40]))
        dur = rng.randint(6, 14)
        arr = dep + timedelta(hours=dur)
        ret = back_day.replace(hour=rng.choice([7, 11, 15, 19]), minute=rng.choice([0, 30]))
        stops = rng.choice([0, 0, 1, 1, 2])
        ret_dur = max(5, dur + rng.randint(-2, 2))
        ret_stops = rng.choice([0, stops, 1])
        price = round(rng.uniform(260, 900) - stops * 60, 2)
        options.append({
            "option_id": f"F{i + 1}",
            "airline": (al := rng.choice(AIRLINES)),
            "route": f"{origin} -> {destination} (round trip)",
            "stops": stops,
            "departure_time": dep.isoformat(timespec="minutes"),
            "arrival_time": arr.isoformat(timespec="minutes"),
            "return_departure_time": ret.isoformat(timespec="minutes"),
            "return_arrival_time": (ret + timedelta(hours=ret_dur)).isoformat(timespec="minutes"),
            "return_airline": al,
            "return_stops": ret_stops,
            "return_duration_hours": ret_dur,
            "duration_hours": dur,
            "price": price,
            "booking_url": f"https://www.google.com/travel/flights?q=Flights%20{origin}%20to%20{destination}%20{start_date}",
            "trip_shape": _shape(arr, ret),
            "source": "mock",
        })
    if max_price:
        options = [o for o in options if o["price"] <= max_price] or options[:1]
    return sorted(options, key=lambda o: o["price"])


def _serp(params, key):
    r = requests.get("https://serpapi.com/search.json", timeout=20, params={**params, "currency": "USD", "api_key": key})
    r.raise_for_status()
    return r.json()


def _t(leg_airport):
    return datetime.fromisoformat(leg_airport["time"].replace(" ", "T"))


RETURN_LOOKUPS = 3  # each one is an extra SerpAPI call, so only the top few round trips get a real return flight


def _serpapi(origin, destination, start_date, end_date, key):
    base = {"engine": "google_flights", "departure_id": origin, "arrival_id": destination,
            "outbound_date": str(start_date), "return_date": str(end_date)}
    data = _serp(base, key)
    options = []
    for i, f in enumerate(((data.get("best_flights") or []) + (data.get("other_flights") or []))[:RETURN_LOOKUPS]):
        legs = f["flights"]
        dep, arr = _t(legs[0]["departure_airport"]), _t(legs[-1]["arrival_airport"])
        # Google Flights gives the flight home in a second search, keyed by this outbound's departure_token.
        back = None
        if f.get("departure_token"):
            try:
                rd = _serp({**base, "departure_token": f["departure_token"]}, key)
                back = ((rd.get("best_flights") or []) + (rd.get("other_flights") or []) or [None])[0]
            except Exception:
                back = None
        if back:
            bl = back["flights"]
            ret, ret_arr = _t(bl[0]["departure_airport"]), _t(bl[-1]["arrival_airport"])
            ret_info = {"return_airline": bl[0].get("airline"), "return_stops": len(bl) - 1,
                        "return_duration_hours": round(back.get("total_duration", 0) / 60, 1),
                        "return_arrival_time": ret_arr.isoformat(timespec="minutes")}
            price = float(back.get("price") or f.get("price", 0))  # the return search shows the full round-trip price
        else:
            ret = datetime.fromisoformat(f"{end_date}T12:00")  # couldn't look it up: assume midday
            ret_info = {"return_airline": None, "return_stops": None, "return_duration_hours": None,
                        "return_arrival_time": None}
            price = float(f.get("price", 0))
        options.append({
            "option_id": f"F{i + 1}", "airline": legs[0].get("airline", "?"),
            "route": f"{origin} -> {destination} (round trip)", "stops": len(legs) - 1,
            "departure_time": dep.isoformat(timespec="minutes"), "arrival_time": arr.isoformat(timespec="minutes"),
            "return_departure_time": ret.isoformat(timespec="minutes"), **ret_info,
            "duration_hours": round(f.get("total_duration", 0) / 60, 1), "price": price,
            "booking_url": data.get("search_metadata", {}).get("google_flights_url", ""),
            "trip_shape": _shape(arr, ret), "source": "serpapi"})
    return options


def search_flights(origin, destination, start_date, end_date, max_price=None):
    key = os.environ.get("SERPAPI_KEY")
    if key:
        try:
            opts = _serpapi(origin, destination, start_date, end_date, key)
            if max_price:
                opts = [o for o in opts if o["price"] <= max_price] or opts[:1]
            if opts:
                return opts
        except Exception:
            pass  # fall through to mock so the demo keeps working
    return _mock(origin, destination, start_date, end_date, max_price)
