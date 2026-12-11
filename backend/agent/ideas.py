"""Top ideas for the trip: things to do the traveler browses and picks before Otto builds the days.

About 5 per day (capped so long trips stay browsable), matched to what they said they like, each with a
rough per-person cost. Saved in the trip state; Otto then plans the days around exactly the picks.
"""
import json
import re

from agent import images, state
from agent.db import q

PROMPT = """Give {per} options for EACH day of this trip to {city}, {country}, as a JSON array only (no prose, no markdown):
about {acts} things to do and {eats} places to eat per day. No hotels or places to stay (that's already booked).
The trip is {days} days ({start} to {end}); plan days 1 to {days}. What the traveler told us: {vibe}.
For each day, options should work together geographically (nearby neighborhoods) and fit that day: Day 1 is the
arrival day and Day {days} the departure day, so keep those lighter. Favor what they like; mix must-sees with hidden
gems; a long trip can have a day trip as an option. Food spots must match their food picks and treat any diet
(vegetarian, vegan, halal, gluten-free) or allergy in their notes as a hard rule. Don't repeat a place across days.
Use real, named places that are open and operating now. Never suggest a place that has permanently closed or
that you're unsure still exists; long-running, well-known places are safest.
Each item: {{"day": number, "kind": "activity" or "restaurant", "name": str (just the place/experience name), "description": str (one plain sentence),
"category": one of "Sights","Museums","Outdoors","Food & drink","Nightlife","Music","Day trip","Shopping","Tours",
"area": str (neighborhood), "time_of_day": one of "morning","afternoon","evening","night",
"hours": number, "cost": number (USD per person, 0 if free),
"why": str (one or two plain sentences on why it's worth it / what it's like),
"website": str (official website URL if you're confident it exists, else "")}}"""


def _parse(text):
    text = re.sub(r"^```(?:json)?|```$", "", text.strip(), flags=re.M).strip()
    start, end = text.find("["), text.rfind("]")
    return json.loads(text[start:end + 1]) if start != -1 else []


def generate(trip_id, client):
    t = q.get_trip(trip_id)
    days = t.get("num_days") or 3
    per = 5 if days <= 7 else 4 if days <= 10 else 3  # keep long trips browsable (and the reply a sane size)
    eats = 2
    n = per * days
    msg = PROMPT.format(per=per, acts=per - eats, eats=eats, city=t["city"], country=t.get("country") or "", days=days, start=t["start_date"],
                        end=t["end_date"], vibe=t.get("vibe") or "no preferences given")
    out = client.messages.create(system="You are a precise travel researcher. Reply with JSON only.",
                                 messages=[{"role": "user", "content": msg}], max_tokens=12000)
    text = "".join(getattr(b, "text", "") for b in out.content)
    raw = _parse(text)
    ideas = []
    for i, x in enumerate(raw[:n]):
        if not isinstance(x, dict) or not x.get("name"):
            continue
        day = int(x.get("day") or 1)
        if not 1 <= day <= days:
            continue
        kind = "restaurant" if x.get("kind") == "restaurant" or x.get("category") == "Food & drink" else "activity"
        ideas.append({"id": f"I{i + 1}", "day": day, "kind": kind, "name": str(x["name"])[:80], "description": str(x.get("description", ""))[:200].replace("*", ""),
                      "category": str(x.get("category", "Sights")), "area": str(x.get("area", ""))[:40],
                      "time_of_day": x.get("time_of_day") if x.get("time_of_day") in ("morning", "afternoon", "evening", "night") else "afternoon",
                      "hours": float(x.get("hours") or 2), "cost": float(x.get("cost") or 0),
                      "why": str(x.get("why", ""))[:400].replace("*", ""),
                      "website": str(x.get("website") or "") if str(x.get("website") or "").startswith("http") else ""})
    from concurrent.futures import ThreadPoolExecutor
    from agent import placeinfo
    with ThreadPoolExecutor(max_workers=8) as pool:
        # Check every idea against Google Maps: places that are closed or that Maps can't find are dropped.
        infos = list(pool.map(lambda i: placeinfo.lookup(i["name"], t["city"]), ideas))
        ideas = [i for i, info in zip(ideas, infos) if placeinfo.keep(i["name"], info)]
        for idea, img in zip(ideas, pool.map(lambda i: images.photo(i["name"], t["city"]), ideas)):
            idea["image"] = img
    images.unique(ideas)
    st = state.load(trip_id)
    st["ideas"] = ideas
    state.save(trip_id, st)
    return ideas
