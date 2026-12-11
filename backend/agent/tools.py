"""Tools the otter can call. Each tool = JSON schema (for Claude) + a Python handler.

Golden rule from the proposal: the model never does budget math. Every write goes
through the DB, and every tool result hands back the DB's numbers (remaining money,
day energy) so the model reasons from facts.

jj's activity / food / weather tools plug in with `register_tool(...)` -- see
`agent/places_fallback.py` for the shape. Until jj's land, the fallbacks are used.
"""
from datetime import datetime
import re
import inspect
import json

from agent import flights, geo, itinerary, state, weather
from agent.db import q

TOOLS: dict[str, dict] = {}


def register_tool(name, description, schema, handler):
    """schema = JSON-schema 'properties' dict; handler(trip_id, **args) -> dict."""
    required = [k for k, v in schema.items() if not v.pop("optional", False)]
    TOOLS[name] = {
        "spec": {"name": name, "description": description,
                 "input_schema": {"type": "object", "properties": schema, "required": required}},
        "handler": handler,
    }


def specs(names=None):
    return [t["spec"] for n, t in TOOLS.items() if names is None or n in names]


def run(trip_id, name, args) -> str:
    if name not in TOOLS:
        return json.dumps({"error": f"unknown tool {name}"})
    handler = TOOLS[name]["handler"]
    # Models sometimes add fields the tool doesn't take; drop them instead of failing the call.
    params = inspect.signature(handler).parameters
    if not any(p.kind == p.VAR_KEYWORD for p in params.values()):
        args = {k: v for k, v in args.items() if k in params}
    try:
        return json.dumps(handler(trip_id, **args), default=str)
    except Exception as e:  # the model sees the error and can recover
        return json.dumps({"error": f"{type(e).__name__}: {e}"})


def _money(trip_id):
    trip = q.get_trip(trip_id)
    spent = q.get_total_spent(trip_id)
    return {"budget": float(trip["budget"]), "spent": spent, "remaining": round(float(trip["budget"]) - spent, 2)}


def _day_view(trip_id, day):
    st = state.load(trip_id)
    d = itinerary.day_summary(trip_id, day, pace=st["pace"], shape=st["shape"], day_overrides=state.overrides(st))
    return {"day_number": day, "energy": d["energy"], "energy_cap": d.get("energy_cap"), "feel": d.get("feel"),
            "items": [{"item_id": i["item_id"], "type": i["item_type"], "name": i["item_name"],
                       "time_of_day": i["time_of_day"], "cost": i["cost"]} for i in d["items"]]}


# ---------------- core tools (Rori) ----------------
def _get_trip_overview(trip_id):
    st = state.load(trip_id)
    it = itinerary.build(trip_id, pace=st["pace"], shape=st["shape"], day_overrides=state.overrides(st))
    t = it["trip"]
    return {
        "destination": f"{t['city']}, {t['country']}", "departing_from": t["departing_from"],
        "dates": f"{t['start_date']} to {t['end_date']}", "num_days": t["num_days"], "vibe": t["vibe"],
        "pace": st["pace"], "flight_shape": st["shape"], **_money(trip_id),
        "days": [{"day": d["day_number"], "energy": f"{d['energy']}/{d['energy_cap']}", "feel": d["feel"],
                  "items": [f"[{i['item_id']}] {i['time_of_day'] or '-'}: {i['item_name']} (${i['cost']})"
                            for i in d["items"]]} for d in it["days"]],
    }


def _code(text):
    m = re.search(r"\(([A-Z]{3})\)", str(text or ""))
    return m.group(1) if m else ""


def _route(t, st):
    """(origin, destination, km) for flight search: airport codes when we have them, plus the distance."""
    origin = st.get("origin_code") or _code(t["departing_from"]) or t["departing_from"]
    dest = st.get("dest_code") or _code(t["city"]) or t["city"]
    if "km" not in st:
        a = geo.locate(re.sub(r"\s*\(.*\)", "", t["departing_from"]), "origin")
        b = geo.city_center(t)
        st["km"] = flights.km(a, b) if a and b else None
        state.save(t["trip_id"], st)
    return origin, dest, st.get("km")


def _search_flights(trip_id, max_price=None):
    t = q.get_trip(trip_id)
    left = _money(trip_id).get("remaining") or float(t.get("budget") or 0)
    cap = min(max_price, left) if max_price and left else (max_price or left or None)
    st = state.load(trip_id)
    route = _route(t, st)
    opts = flights.search_flights(*route, t["start_date"], t["end_date"], cap)
    st["flight_options"] = opts
    state.save(trip_id, st)
    out = {"options": opts, **_money(trip_id)}
    if opts and all(o.get("over_budget") for o in opts):
        out["note"] = (f"No round trip fits the budget: the cheapest is ${opts[0]['price']:.0f}. Still show these "
                       "options, but tell the traveler plainly and offer to raise the budget or try other dates.")
    return out


def _flight_card(f):
    """One leg as a listing card (the chat shows these; FlightDetail opens on click)."""
    when = lambda t: datetime.fromisoformat(str(t)).strftime("%a %b %-d, %-I:%M %p")
    stops = "direct" if not f["stops"] else f"{f['stops']} stop{'s' if f['stops'] > 1 else ''}"
    if f["leg"] == "out":
        desc = f"Leaves {when(f['departure_time'])} · lands {when(f['arrival_time'])} · Day 1: {f['first_day']}"
    else:
        desc = f"Leaves {when(f['departure_time'])} · home {when(f['arrival_time'])} · last day: {f['last_day']}"
    return {"id": f["option_id"], "name": f"{f['airline']} · {stops}", "price": f["price"], "description": desc,
            "over_budget": bool(f.get("over_budget")),
            "flight": {k: f.get(k) for k in ("leg", "airline", "stops", "from", "to", "departure_time", "arrival_time",
                                             "duration_hours", "first_day", "last_day", "booking_url", "source")}}


def select_flight(trip_id, option_id):
    """Pick a flight. F… = flight there (then the flights back are shown); R… = flight back (books both).
    Also called directly by the API when the user clicks a flight card."""
    st = state.load(trip_id)
    option_id = str(option_id).upper()
    if option_id.startswith("F"):
        out = next((o for o in st.get("flight_options", []) if o["option_id"] == option_id), None)
        if not out:
            return {"error": f"no flight option {option_id}; search first"}
        t = q.get_trip(trip_id)
        backs = flights.search_returns(*_route(t, st), t["start_date"], t["end_date"], out)
        left = _money(trip_id).get("remaining") or float(t.get("budget") or 0)
        if left:  # only round trips that fit the budget (keep the cheapest if none do)
            fits = [b for b in backs if b["price"] <= left]
            if not fits:
                for b in backs:
                    b["over_budget"] = True
            backs = fits or backs
        st["outbound"], st["return_options"] = out, backs
        st["pending"] = {"kind": "flight", "leg": "back", "day_number": None,
                         "prompt": f"Pick your flight back to {out['from']}", "options": [_flight_card(f) for f in backs[:4]]}
        state.save(trip_id, st)
        return {"outbound_picked": out, "return_options": backs[:4],
                "next": "The flights back are now shown to the traveler. Stop and wait for them to pick one, "
                        "then call select_flight with that R option_id."}

    ret = next((o for o in st.get("return_options", []) if o["option_id"] == option_id), None)
    out = st.get("outbound")
    if not ret or not out:
        return {"error": f"no flight back {option_id}; pick the flight there first"}
    booking = flights.combine(out, ret)
    for it in q.get_trip_items(trip_id):  # one round trip per trip: drop any earlier pair
        if it["item_type"] == "flight":
            q.remove_item(trip_id, it["item_id"])
    stops = lambda n: "direct" if not n else f"{n} stop{'s' if n > 1 else ''}"
    # The flight there carries the round-trip price; the flight back costs $0 so it isn't counted twice.
    item_id = q.add_flight(trip_id, 1, f"{out['from']} → {out['to']} (there)",
                           f"{out['airline']}, {stops(out['stops'])}, round-trip price", booking["price"],
                           out["departure_time"], out["arrival_time"])
    if item_id == -1:
        return {"error": "this round trip costs more than the whole remaining budget", **_money(trip_id)}
    last = q.get_trip(trip_id).get("num_days") or 1
    q.add_flight(trip_id, last, f"{ret['from']} → {ret['to']} (back)",
                 f"{ret['airline']}, {stops(ret['stops'])}, included in round trip", 0,
                 ret["departure_time"], ret["arrival_time"])
    clear_pending(trip_id)
    st = state.load(trip_id)
    st["shape"], st["booking_url"] = booking["trip_shape"], booking["booking_url"]
    state.save(trip_id, st)
    return {"item_id": item_id, "flight": booking, **_money(trip_id)}


def _add_to_day(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address="", link="",
                price_options=None):
    t = q.get_trip(trip_id)
    if not 1 <= day_number <= (t["num_days"] or 1):
        return {"error": f"day must be 1..{t['num_days']}"}
    if item_type in ("activity", "restaurant"):
        from agent import placeinfo
        if not placeinfo.keep(item_name, placeinfo.lookup(item_name, t["city"])):
            return {"error": "not_real_or_closed",
                    "detail": f"Google Maps can't find {item_name} open in this city. Pick a different, well-known place."}
    before = _day_view(trip_id, day_number)
    projected = before["energy"] + itinerary.item_energy(
        {"item_type": item_type, "item_name": item_name, "description": description})
    if item_type == "activity" and before["energy_cap"] is not None and projected > before["energy_cap"]:
        return {"error": "too_tiring", "detail": f"Day {day_number} would hit energy {projected}/{before['energy_cap']}. "
                "Pick something gentler, another day, or remove something.", "day": before}
    # Only keep links that came from a real listing; the model can make up URLs that look right but go nowhere.
    # Without one, the place page finds the real Google Maps record by name.
    real = {s.get("link") for s in state.load(trip_id).get("stay_options", []) if s.get("link")}
    link = link if link in real else ""
    item_id = q.add_item(trip_id, day_number, item_type, item_name, description, time_of_day, float(cost), address, link)
    if item_id != -1:
        clear_pending(trip_id)
    if item_id == -1:
        return {"error": "over_budget", **_money(trip_id)}
    if price_options:
        st = state.load(trip_id)
        st.setdefault("price_options", {})[str(item_id)] = [
            {"label": str(o.get("label", ""))[:40], "price": float(o.get("price", 0))} for o in price_options][:4]
        state.save(trip_id, st)
    return {"item_id": item_id, **_money(trip_id), "day": _day_view(trip_id, day_number)}


def _show_options(trip_id, kind, options, day_number=None, prompt=""):
    """Put listings in front of the traveler (cards with photos + prices) and wait for their pick."""
    st = state.load(trip_id)
    leg = None
    if kind == "flight":
        # Flights there come from the real search results, so the cards match what select_flight books.
        # (Flights back are shown by select_flight itself once the flight there is picked.)
        ids = {str(o.get("option_id")).upper() for o in options if isinstance(o, dict)}
        # R… ids (or a flight there already picked) mean the flights back; otherwise the flights there.
        back = any(i.startswith("R") for i in ids) and st.get("return_options")
        pool = st.get("return_options", []) if back else st.get("flight_options", [])
        found = [f for f in pool if not ids or f["option_id"] in ids] or pool
        opts, leg = [_flight_card(f) for f in found[:4]], ("back" if back else "out")
        if back:
            prompt = prompt or f"Pick your flight back to {st['outbound']['from']}"
    elif kind == "hotel" and st.get("stay_options") and any(str(o.get("option_id", "")).upper().startswith("S")
                                                           for o in options if isinstance(o, dict)):
        # Real listings from find_hotels: photos, rating, live price and a link to the listing.
        ids = [str(o.get("option_id")).upper() for o in options if isinstance(o, dict)]
        pool = {s["option_id"]: s for s in st["stay_options"]}
        opts = [{"id": s["option_id"], "name": s["name"], "price": s["price"], "area": s["area"],
                 "description": s["description"], "image": (s["photos"] or [None])[0], "photos": s["photos"],
                 "rating": s["rating"], "reviews": s["reviews"], "nightly": s["nightly"], "link": s["link"],
                 "type": s["type"], "real": True} for i in ids[:6] if (s := pool.get(i))]
    else:
        opts = [{"id": str(n), "name": str(o.get("name", ""))[:80], "price": float(o.get("price", 0)),
                 "description": str(o.get("description", ""))[:160], "area": str(o.get("area", ""))[:40]}
                for n, o in enumerate(options[:6 if kind == "hotel" else 4]) if isinstance(o, dict) and o.get("name")]
        left = _money(trip_id)["remaining"]
        if kind == "hotel" and left > 0:  # only stays that fit what's left (keep the cheapest if none do)
            opts = [o for o in opts if o["price"] <= left] or sorted(opts, key=lambda o: o["price"])[:1]
    if not opts:
        return {"error": "no options to show"}
    st["pending"] = {"kind": kind, "leg": leg, "day_number": day_number, "prompt": prompt[:160], "options": opts}
    state.save(trip_id, st)
    return {"shown": len(opts), "next": "Stop here and wait for the traveler to pick one."}


def clear_pending(trip_id):
    st = state.load(trip_id)
    if st.pop("pending", None) is not None:
        state.save(trip_id, st)


def _get_weather(trip_id):
    t = q.get_trip(trip_id)
    c = geo.city_center(t)
    if not c:
        return {"error": "couldn't find the city on the map"}
    days = weather.daily(c[0], c[1], t["start_date"], t["end_date"])
    return {"days": [{"day_number": n + 1, **w} for n, w in enumerate(days)],
            "note": "source=typical means last year's weather on these dates, not a forecast"}


def _update_trip(trip_id, budget=None, vibe=None, travelers=None, notes=None):
    """Save what the traveler told Otto. Budget lives in the DB; the rest is agent state."""
    t = q.get_trip(trip_id)
    q.save_trip_details(trip_id, t["departing_from"], t["city"], t["start_date"], t["end_date"],
                        float(budget) if budget is not None else float(t["budget"] or 0),
                        vibe if vibe is not None else (t.get("vibe") or ""))
    st = state.load(trip_id)
    prefs = st.setdefault("prefs", {})
    if travelers is not None:
        prefs["travelers"] = travelers
    if notes:
        prefs["notes"] = notes
    state.save(trip_id, st)
    return {"saved": True, **_money(trip_id), "prefs": prefs}


def _remove_item(trip_id, item_id):
    ok = q.remove_item(trip_id, item_id)
    return {"removed": bool(ok), **_money(trip_id)}


def _get_remaining_budget(trip_id):
    return {**_money(trip_id), "by_type": q.get_spent_by_type(trip_id)}


def _get_day(trip_id, day_number):
    return _day_view(trip_id, day_number)


def _clear_day(trip_id, day_number):
    q.clear_day(trip_id, day_number)
    return {"cleared": day_number, **_money(trip_id)}


def _set_day_energy(trip_id, day_number, energy_cap):
    st = state.load(trip_id)
    st["day_overrides"][str(day_number)] = int(energy_cap)
    state.save(trip_id, st)
    return _day_view(trip_id, day_number)


def _think(trip_id, label, detail):
    """Visible reasoning step for t.o's reasoning panel / agent brain tab."""
    return {"step_number": q.add_step(trip_id, label, detail)}


register_tool("get_trip_overview", "Trip facts, money left, pace, flight shape, and every day's items + energy.",
              {}, _get_trip_overview)
register_tool("search_flights", "Search flights THERE for this trip (each priced as the cheapest round trip starting with it).",
              {"max_price": {"type": "number", "description": "Optional price ceiling", "optional": True}},
              _search_flights)
register_tool("select_flight", "Call with the traveler's pick. F… = flight there: this shows them the flights back, then wait. "
              "R… = flight back: books the round trip. Only call after the user picks.",
              {"option_id": {"type": "string"}}, select_flight)
register_tool("add_to_day", "Add a hotel, restaurant or activity to a day. The DB rejects it if it breaks the "
              "money budget, and activities are rejected if they'd exceed that day's energy cap.",
              {"day_number": {"type": "integer"},
               "item_type": {"type": "string", "enum": ["hotel", "restaurant", "activity"]},
               "item_name": {"type": "string"}, "description": {"type": "string"},
               "time_of_day": {"type": "string", "enum": ["morning", "afternoon", "evening", "night"]},
               "cost": {"type": "number", "description": "USD for the whole party"},
               "address": {"type": "string", "optional": True}, "link": {"type": "string", "optional": True},
               "price_options": {"type": "array", "optional": True,
                                 "description": "2-3 real price tiers for this kind of thing, cheapest first, e.g. "
                                                "[{label:'Street food',price:12},{label:'Sit-down',price:35},{label:'Tasting menu',price:120}]. "
                                                "`cost` must equal the tier you picked.",
                                 "items": {"type": "object", "properties": {"label": {"type": "string"},
                                                                            "price": {"type": "number"}}}}},
              _add_to_day)
register_tool("show_options", "Show the traveler 3-4 listings to choose from as cards (photos and prices are added "
              "for you). Use for the flight (pass option_ids from search_flights) and the hotel, and for any big "
              "choice. After calling it, end your turn with one short line and WAIT for their pick.",
              {"kind": {"type": "string", "enum": ["flight", "hotel", "restaurant", "activity"]},
               "options": {"type": "array", "description": "flight: [{option_id}]. others: [{name, price, description, area}] "
                           "with real, named places; price = total USD for the stay/visit",
                           "items": {"type": "object", "properties": {"option_id": {"type": "string"}, "name": {"type": "string"},
                                     "price": {"type": "number"}, "description": {"type": "string"}, "area": {"type": "string"}}}},
               "day_number": {"type": "integer", "optional": True},
               "prompt": {"type": "string", "optional": True, "description": "Short heading, e.g. 'Pick your hotel'"}},
              _show_options)
register_tool("get_weather", "Daily weather for the trip (forecast if soon, otherwise typical for those dates). "
              "Check it before planning: put outdoor things on dry days and museums/food halls on wet ones.",
              {}, _get_weather)
register_tool("update_trip", "Save the traveler's answers: total budget in USD, vibe/interests, who's going, and any "
              "other notes (diet, mobility, must-sees). Call this as soon as they tell you, before planning.",
              {"budget": {"type": "number", "optional": True}, "vibe": {"type": "string", "optional": True},
               "travelers": {"type": "string", "optional": True}, "notes": {"type": "string", "optional": True}},
              _update_trip)
register_tool("remove_item", "Remove one item by item_id.", {"item_id": {"type": "integer"}}, _remove_item)
register_tool("get_remaining_budget", "Money from the database: budget, spent, remaining, spent per type.",
              {}, _get_remaining_budget)
register_tool("get_day", "Items + energy for one day.", {"day_number": {"type": "integer"}}, _get_day)
register_tool("clear_day", "Remove everything except the flight from one day so it can be re-planned.",
              {"day_number": {"type": "integer"}}, _clear_day)
register_tool("set_day_energy", "Change one day's energy cap (chill≈4, balanced≈8, packed≈11) before re-planning it.",
              {"day_number": {"type": "integer"}, "energy_cap": {"type": "integer"}}, _set_day_energy)
register_tool("think", "Log a short visible reasoning step the traveler can watch. Use before big decisions.",
              {"label": {"type": "string", "description": "3-6 words"},
               "detail": {"type": "string", "description": "one or two sentences"}}, _think)

# fallbacks for jj's tools -- registered last so jj's real ones can overwrite them
from agent import places_fallback  # noqa: E402,F401
