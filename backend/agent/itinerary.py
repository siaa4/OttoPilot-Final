"""Itinerary builder: turns flat trip_items rows into days, and scores each day's energy.

The "energy" idea is what makes OttoPilot different from a booking site: a day isn't
just a list of things that fit the money budget, it also has to fit a *body* budget.
Every item costs energy points; each day gets a cap from the traveler's pace and from
the flight (landing at 9pm means Day 1 is nearly empty). Re-planning "make Day 3 chill"
literally lowers that day's cap and rebuilds it.
"""
from collections import defaultdict

from agent.db import q

SLOTS = ["morning", "afternoon", "evening", "night"]
ENERGY = {"activity": 3, "restaurant": 0, "hotel": 0, "flight": 2}
PACE_CAP = {"chill": 5, "balanced": 8, "packed": 11}
SHAPE_CAP = {"evening-only": 2, "half-day": 5, "full-day": None, "none": 0, "morning-only": 3}

# energy overrides the agent can attach by naming words (hike = harder than a museum)
HARD_WORDS = ("hike", "climb", "day trip", "bike", "kayak", "surf", "tour")
EASY_WORDS = ("spa", "beach", "park", "cafe", "café", "garden", "sunset", "market")


def item_energy(item: dict) -> int:
    base = ENERGY.get(item.get("item_type"), 2)
    text = f"{item.get('item_name', '')} {item.get('description', '')}".lower()
    if item.get("item_type") == "activity":
        if any(w in text for w in HARD_WORDS):
            base += 2
        elif any(w in text for w in EASY_WORDS):
            base -= 1
    return max(base, 0)


def day_cap(day: int, num_days: int, pace: str, shape: dict | None) -> int:
    cap = PACE_CAP.get(pace, 8)
    if shape:
        if day == 1 and SHAPE_CAP.get(shape.get("first_day")) is not None:
            cap = min(cap, SHAPE_CAP[shape["first_day"]])
        if day == num_days and SHAPE_CAP.get(shape.get("last_day")) is not None:
            cap = min(cap, SHAPE_CAP[shape["last_day"]])
    return cap


def build(trip_id: int, pace: str = "balanced", shape: dict | None = None, day_overrides: dict | None = None) -> dict:
    """Full itinerary for the frontend + PDF: days, slots, money, energy."""
    trip = q.get_trip(trip_id)
    if not trip:
        return {}
    items = q.get_trip_items(trip_id)
    n = trip.get("num_days") or max([i["day_number"] or 1 for i in items] or [1])
    by_day = defaultdict(list)
    for it in items:
        by_day[it["day_number"] or 1].append(it)

    days = []
    for d in range(1, n + 1):
        its = sorted(by_day.get(d, []), key=lambda i: SLOTS.index(i["time_of_day"]) if i.get("time_of_day") in SLOTS else -1)
        energy = sum(item_energy(i) for i in its)
        cap = (day_overrides or {}).get(d) or day_cap(d, n, pace, shape)
        days.append({
            "day_number": d,
            "items": its,
            "spent": round(sum(float(i["cost"] or 0) for i in its), 2),
            "energy": energy,
            "energy_cap": cap,
            "feel": "chill" if energy <= cap * 0.5 else "full" if energy <= cap else "overloaded",
        })

    spent = q.get_total_spent(trip_id)
    return {
        "trip": trip,
        "days": days,
        "budget": float(trip["budget"]),
        "spent": spent,
        "remaining": round(float(trip["budget"]) - spent, 2),
        "by_type": q.get_spent_by_type(trip_id),
    }


def day_summary(trip_id: int, day: int, **kw) -> dict:
    it = build(trip_id, **kw)
    for d in it.get("days", []):
        if d["day_number"] == day:
            return d
    return {"day_number": day, "items": [], "energy": 0}
