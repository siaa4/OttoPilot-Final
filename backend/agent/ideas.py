"""Top ideas for the trip: things to do the traveler browses and picks before Otto builds the days.

About 5 per day (capped so long trips stay browsable), matched to what they said they like, each with a
rough per-person cost. Saved in the trip state; Otto then plans the days around exactly the picks.
"""
import json
import re

from agent import images, state
from agent.db import q

PROMPT = """List the {n} best things to do in {city}, {country} for this traveler, as a JSON array only (no prose,
no markdown). They're there {days} days ({start} to {end}). What they told us: {vibe}.
Mix famous must-sees with hidden gems; favor what they like; vary neighborhoods and cost; include a couple of day trips
if the stay is long. Use real, named places that exist.
Each item: {{"name": str (just the place/experience name), "description": str (one plain sentence, no asterisks),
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
    n = max(6, min(5 * days, 20))
    msg = PROMPT.format(n=n, city=t["city"], country=t.get("country") or "", days=days, start=t["start_date"],
                        end=t["end_date"], vibe=t.get("vibe") or "no preferences given")
    out = client.messages.create(system="You are a precise travel researcher. Reply with JSON only.",
                                 messages=[{"role": "user", "content": msg}], max_tokens=4000)
    text = "".join(getattr(b, "text", "") for b in out.content)
    raw = _parse(text)
    ideas = []
    for i, x in enumerate(raw[:n]):
        if not isinstance(x, dict) or not x.get("name"):
            continue
        ideas.append({"id": f"I{i + 1}", "name": str(x["name"])[:80], "description": str(x.get("description", ""))[:200].replace("*", ""),
                      "category": str(x.get("category", "Sights")), "area": str(x.get("area", ""))[:40],
                      "time_of_day": x.get("time_of_day") if x.get("time_of_day") in ("morning", "afternoon", "evening", "night") else "afternoon",
                      "hours": float(x.get("hours") or 2), "cost": float(x.get("cost") or 0),
                      "why": str(x.get("why", ""))[:400].replace("*", ""),
                      "website": str(x.get("website") or "") if str(x.get("website") or "").startswith("http") else ""})
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=8) as pool:
        for idea, img in zip(ideas, pool.map(lambda i: images.photo(i["name"], t["city"]), ideas)):
            idea["image"] = img
    st = state.load(trip_id)
    st["ideas"] = ideas
    state.save(trip_id, st)
    return ideas
