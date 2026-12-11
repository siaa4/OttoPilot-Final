"""Flight search.

Uses SerpAPI's Google Flights engine when SERPAPI_KEY is set; otherwise falls back to
a deterministic mock so demos never die on a rate limit. Same route + date always
gives the same mock options, so the UI and tests are stable.

Two steps, like Google Flights: search_flights() lists flights THERE (each priced as the cheapest
round trip that starts with it); after the traveler picks one, search_returns() lists flights BACK
for it, each priced as the full round trip. combine() joins the two picks into one booking.

Flight times shape the trip: a late arrival makes Day 1 a soft landing, an early flight home
leaves nothing planned on the last day (see first_day() / last_day()).
"""
import hashlib
import os
import random
from datetime import datetime, timedelta

import requests

AIRLINES = ["TAP Air Portugal", "Delta", "United", "JetBlue", "Air France", "Iberia", "Lufthansa", "KLM"]


def first_day(arrive: datetime) -> str:
    if arrive.hour >= 17 or arrive.hour < 6:
        return "evening-only"      # land late: dinner near the hotel, nothing else
    return "half-day" if arrive.hour >= 12 else "full-day"


def last_day(ret_depart: datetime) -> str:
    return "none" if ret_depart.hour < 13 else "morning-only"


def _iso(d):
    return d.isoformat(timespec="minutes")


def _leg(option_id, leg, airline, stops, dep, arr, hours, price, origin, destination, **extra):
    return {"option_id": option_id, "leg": leg, "airline": airline, "stops": stops,
            "from": origin, "to": destination, "departure_time": _iso(dep), "arrival_time": _iso(arr),
            "duration_hours": hours, "price": round(float(price), 2), **extra}


# ---------- mock (no SERPAPI_KEY, or the API failed) ----------
def _rng(*parts):
    return random.Random(int(hashlib.md5("|".join(map(str, parts)).encode()).hexdigest()[:8], 16))


def _mock_out(origin, destination, start_date, end_date):
    rng = _rng(origin, destination, start_date)
    day = datetime.fromisoformat(str(start_date))
    out = []
    for i in range(5):
        dep = day.replace(hour=rng.choice([6, 9, 13, 18, 21, 22]), minute=rng.choice([0, 15, 40]))
        hours = rng.randint(6, 14)
        stops = rng.choice([0, 0, 1, 1, 2])
        out.append(_leg(f"F{i + 1}", "out", rng.choice(AIRLINES), stops, dep, dep + timedelta(hours=hours), hours,
                        rng.uniform(260, 900) - stops * 60, origin, destination, source="mock"))
    return out


def _mock_back(origin, destination, end_date, outbound):
    rng = _rng(origin, destination, end_date, outbound["option_id"])
    day = datetime.fromisoformat(str(end_date))
    back = []
    for i in range(4):
        dep = day.replace(hour=rng.choice([7, 10, 13, 16, 19, 22]), minute=rng.choice([0, 30]))
        hours = max(5, outbound["duration_hours"] + rng.randint(-2, 2))
        stops = rng.choice([0, 0, 1, 2])
        airline = outbound["airline"] if rng.random() < 0.7 else rng.choice(AIRLINES)
        back.append(_leg(f"R{i + 1}", "back", airline, stops, dep, dep + timedelta(hours=hours), hours,
                         outbound["price"] + rng.uniform(-30, 140) - stops * 25, destination, origin, source="mock"))
    return back


# ---------- SerpAPI Google Flights ----------
def _serp(params, key):
    r = requests.get("https://serpapi.com/search.json", timeout=20, params={**params, "currency": "USD", "api_key": key})
    r.raise_for_status()
    return r.json()


def _t(airport):
    return datetime.fromisoformat(airport["time"].replace(" ", "T"))


def _serp_base(origin, destination, start_date, end_date):
    return {"engine": "google_flights", "departure_id": origin, "arrival_id": destination,
            "outbound_date": str(start_date), "return_date": str(end_date)}


def _serp_legs(data, prefix, leg, origin, destination):
    out = []
    for i, f in enumerate(((data.get("best_flights") or []) + (data.get("other_flights") or []))[:6]):
        legs = f["flights"]
        out.append(_leg(f"{prefix}{i + 1}", leg, legs[0].get("airline", "?"), len(legs) - 1,
                        _t(legs[0]["departure_airport"]), _t(legs[-1]["arrival_airport"]),
                        round(f.get("total_duration", 0) / 60, 1), f.get("price", 0), origin, destination,
                        departure_token=f.get("departure_token"), source="serpapi",
                        booking_url=data.get("search_metadata", {}).get("google_flights_url", "")))
    return out


# ---------- public ----------
def search_flights(origin, destination, start_date, end_date, max_price=None):
    """Flights THERE. price = cheapest round trip starting with this flight."""
    key = os.environ.get("SERPAPI_KEY")
    opts = []
    if key:
        try:
            opts = _serp_legs(_serp(_serp_base(origin, destination, start_date, end_date), key), "F", "out",
                              origin, destination)
        except Exception:
            opts = []  # fall through to mock so the demo keeps working
    opts = opts or _mock_out(origin, destination, start_date, end_date)
    for o in opts:
        o["first_day"] = first_day(datetime.fromisoformat(o["arrival_time"]))
    if max_price:
        opts = [o for o in opts if o["price"] <= max_price] or opts[:1]
    return sorted(opts, key=lambda o: o["price"])


def search_returns(origin, destination, start_date, end_date, outbound):
    """Flights BACK for the chosen flight there. price = the whole round trip."""
    key = os.environ.get("SERPAPI_KEY")
    opts = []
    if key and outbound.get("departure_token"):
        try:
            params = {**_serp_base(origin, destination, start_date, end_date),
                      "departure_token": outbound["departure_token"]}
            opts = _serp_legs(_serp(params, key), "R", "back", destination, origin)
        except Exception:
            opts = []
    opts = opts or _mock_back(origin, destination, end_date, outbound)
    for o in opts:
        o["last_day"] = last_day(datetime.fromisoformat(o["departure_time"]))
    return sorted(opts, key=lambda o: o["price"])


def combine(outbound, ret):
    """One booking from the two picks (price = the round trip, from the return search)."""
    return {"outbound": outbound, "return": ret, "price": ret["price"],
            "trip_shape": {"first_day": outbound["first_day"], "last_day": ret["last_day"]},
            "booking_url": ret.get("booking_url") or outbound.get("booking_url") or
            f"https://www.google.com/travel/flights?q=Flights%20{outbound['from']}%20to%20{outbound['to']}"}
