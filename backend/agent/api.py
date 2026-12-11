"""FastAPI routes for the agent. Enzo mounts this in the main app:

    from agent.api import router as agent_router
    app.include_router(agent_router)

Run standalone for testing:  uvicorn agent.api:app --reload
"""
import os
from fastapi import APIRouter, FastAPI, HTTPException
from pydantic import BaseModel

from agent import geo, images, itinerary, loop, places, state, tools, weather
from agent.db import q

router = APIRouter(prefix="/agent", tags=["agent"])


class FlightSearch(BaseModel):
    max_price: float | None = None


class FlightPick(BaseModel):
    option_id: str


class PlanReq(BaseModel):
    pace: str = "balanced"  # chill | balanced | packed


class ReplanReq(BaseModel):
    request: str


class Decision(BaseModel):
    decision: str  # accept | decline


class Done(BaseModel):
    done: bool


class ChatReq(BaseModel):
    user_id: int
    message: str


class NewTrip(BaseModel):
    name: str = "Traveler"
    email: str = "guest@ottopilot.dev"
    password: str = "guest"
    origin: str
    city: str
    country: str = ""
    start: str  # YYYY-MM-DD
    end: str
    budget: float = 0  # 0 = not set yet; Otto asks for it
    vibe: str = ""
    origin_code: str = ""  # airport codes from the From/To pickers, for real flight search
    dest_code: str = ""
    user_id: int | None = None  # signed-in traveler; otherwise a guest account


class SignUp(BaseModel):
    name: str
    email: str
    password: str


class LogIn(BaseModel):
    email: str
    password: str


@router.get("/place")
def place_info(name: str, city: str, site: str = ""):
    """Exact details for one place (official site, booking link, Wikipedia, its Google Maps page, rating, hours)."""
    from agent import placeinfo
    return placeinfo.links(name, city, site or None)


@router.get("/places")
def place_suggestions(q: str = ""):
    """Typo-tolerant suggestions for the From / To boxes: GET /agent/places?q=lisbn"""
    return places.suggest(q)


@router.post("/auth/signup")
def signup(body: SignUp):
    uid = q.sign_up(body.name.strip(), body.email.strip().lower(), body.password)
    if uid == -1:
        raise HTTPException(409, "That email already has an account. Log in instead.")
    return q.get_user(uid)


@router.post("/auth/login")
def login(body: LogIn):
    uid = q.login(body.email.strip().lower(), body.password)
    if uid in (-1, None):
        raise HTTPException(401, "Wrong email or password.")
    return q.get_user(uid)


@router.get("/users/{user_id}/trips")
def user_trips(user_id: int):
    """Saved trips for the My trips list, newest first."""
    return [t for t in q.get_user_trips(user_id) if t.get("start_date")]


@router.post("/trips/{trip_id}/delete")
def remove_trip(trip_id: int):
    q.delete_trip(trip_id)
    return {"ok": True}


@router.post("/trips")
def create_trip(body: NewTrip):
    """Create a trip for the signed-in user, or for a guest account."""
    if body.user_id and q.get_user(body.user_id):
        uid = body.user_id
    else:
        uid = q.sign_up(body.name, body.email, body.password)
        if uid == -1:
            uid = q.login(body.email, body.password)
    if uid in (-1, None):
        raise HTTPException(401, "could not sign in")
    tid = q.create_trip(uid, body.country or body.city)
    q.save_trip_details(tid, body.origin, body.city, body.start, body.end, body.budget, body.vibe)
    st = state.load(tid)
    st["origin_code"], st["dest_code"] = body.origin_code.upper(), body.dest_code.upper()
    state.save(tid, st)
    return {"user_id": uid, "trip_id": tid}


def _trip(trip_id):
    t = q.get_trip(trip_id)
    if not t:
        raise HTTPException(404, "trip not found")
    if not t.get("start_date"):
        raise HTTPException(400, "save_trip_details first (dates, city, budget)")
    return t


@router.post("/trips/{trip_id}/flights/search")
def search_flights(trip_id: int, body: FlightSearch = FlightSearch()):
    _trip(trip_id)
    q.add_step(trip_id, "Looking for flights", "Comparing flights there for your dates.")
    return tools._search_flights(trip_id, body.max_price)


def _nice(iso):
    """2027-03-12T22:15 -> Fri, Mar 12, 10:15 PM"""
    from datetime import datetime
    d = datetime.fromisoformat(iso)
    return d.strftime("%a, %b %-d, %-I:%M %p")


@router.post("/trips/{trip_id}/flights/select")
def select_flight(trip_id: int, body: FlightPick):
    _trip(trip_id)
    out = tools.select_flight(trip_id, body.option_id)
    if "error" in out:
        raise HTTPException(400, out["error"])
    if "flight" not in out:  # picked the flight there; flights back are now showing
        o = out["outbound_picked"]
        q.add_step(trip_id, "Flight there picked", f"{o['airline']}, lands {_nice(o['arrival_time'])}. Now the flight back.")
        return out
    shape = out["flight"]["trip_shape"]
    q.add_step(trip_id, "Flights locked in",
               f"Day 1 is {shape['first_day'].replace('-', ' ')}, last day is {shape['last_day'].replace('-', ' ')}.")
    return out


class StaySearch(BaseModel):
    kind: str = "hotel"  # "hotel" or "bnb" (Airbnb-style rentals)


class StayPick(BaseModel):
    option_id: str


def _stay_card(s):
    return {"id": s["option_id"], "name": s["name"], "price": s["price"], "area": s["area"],
            "description": s["description"], "image": (s["photos"] or [None])[0], "photos": s["photos"],
            "rating": s["rating"], "reviews": s["reviews"], "nightly": s["nightly"], "link": s["link"],
            "type": s["type"], "amenities": s.get("amenities", []), "real": True}


@router.post("/trips/{trip_id}/stays/search")
def search_stays(trip_id: int, body: StaySearch):
    """The traveler said hotel or BnB: list real places for their dates that fit what's left of the budget."""
    from agent import stays
    t = _trip(trip_id)
    kind = "bnb" if body.kind == "bnb" else "hotel"
    left = tools._money(trip_id)["remaining"]
    found = stays.search(t["city"], t.get("country"), t["start_date"], t["end_date"], kind, left if left > 0 else None)
    st = state.load(trip_id)
    st["stay_kind"], st["stay_options"] = kind, found
    if found:
        st["pending"] = {"kind": "hotel", "leg": None, "day_number": None, "options": [_stay_card(s) for s in found],
                         "prompt": f"Pick your {'Airbnb / BnB' if kind == 'bnb' else 'hotel'} in {t['city']}"}
        q.add_step(trip_id, "Found places to stay", f"{len(found)} {'BnBs' if kind == 'bnb' else 'hotels'} that fit the budget.")
    state.save(trip_id, st)
    return {"found": len(found), "kind": kind}


@router.post("/trips/{trip_id}/stays/select")
def select_stay(trip_id: int, body: StayPick):
    """Book the stay the traveler chose (whole-stay price, on Day 1 at night)."""
    _trip(trip_id)
    st = state.load(trip_id)
    s = next((x for x in st.get("stay_options", []) if x["option_id"] == body.option_id), None)
    if not s:
        raise HTTPException(400, "that place isn't in the list anymore; search again")
    for it in q.get_trip_items(trip_id):  # one place to stay per trip
        if it["item_type"] == "hotel":
            q.remove_item(trip_id, it["item_id"])
    nights = f" (${s['nightly']:.0f}/night)" if s.get("nightly") else " (whole stay)"
    item_id = q.add_item(trip_id, 1, "hotel", s["name"], f"{s['type'].capitalize()}{nights}", "night",
                         s["price"], s["area"], s["link"])
    if item_id == -1:
        raise HTTPException(400, "this stay costs more than what's left of the budget")
    tools.clear_pending(trip_id)
    q.add_step(trip_id, "Stay booked", f"{s['name']}, ${s['price']:.0f} for the whole stay.")
    return {"item_id": item_id, "stay": s, **tools._money(trip_id)}


class IdeasReq(BaseModel):
    refresh: bool = False


class PicksReq(BaseModel):
    ids: list[str]


@router.post("/trips/{trip_id}/ideas")
def trip_ideas(trip_id: int, body: IdeasReq = IdeasReq()):
    """Top things to do for this trip (about 5 per day) for the traveler to browse and pick."""
    from agent import ideas
    _trip(trip_id)
    st = state.load(trip_id)
    if st.get("ideas") and not body.refresh:
        # Re-check saved ideas' photos so old look-alike pictures (from before photos had to match) go away.
        city = q.get_trip(trip_id)["city"]
        from concurrent.futures import ThreadPoolExecutor
        from agent import placeinfo
        with ThreadPoolExecutor(max_workers=8) as pool:
            infos = list(pool.map(lambda i: placeinfo.lookup(i["name"], city), st["ideas"]))
            st["ideas"] = [i for i, info in zip(st["ideas"], infos) if placeinfo.keep(i["name"], info)]
            for i, img in zip(st["ideas"], pool.map(lambda i: images.photo(i["name"], city), st["ideas"])):
                i["image"] = img
        images.unique(st["ideas"])
        state.save(trip_id, st)
        return st["ideas"]
    q.add_step(trip_id, "Finding ideas", "Top things to do that match what you like.")
    return ideas.generate(trip_id, loop._client())


@router.post("/trips/{trip_id}/ideas/plan")
def plan_from_picks(trip_id: int, body: PicksReq):
    """Build the days around the picked ideas."""
    _trip(trip_id)
    pool = {i["id"]: i for i in state.load(trip_id).get("ideas", [])}
    picks = [pool[i] for i in body.ids if i in pool]
    if not picks:
        raise HTTPException(400, "pick at least one idea")
    t = q.get_trip(trip_id)
    out = loop.plan_with_picks(trip_id, picks)
    q.add_message(t["user_id"], trip_id, "otter", out["reply"])
    # They already went through the days and chose what they wanted, so don't make them accept it all again:
    # the built plan starts accepted and confirmed. They can still swap any stop.
    confirm(trip_id)
    return {**out, "itinerary": itinerary_view(trip_id)}


@router.get("/trips/{trip_id}/calendar.ics")
def trip_calendar(trip_id: int):
    """Every flight, the stay and each day's plans as a calendar file (import into Google Calendar)."""
    from fastapi.responses import Response
    from agent import pdf
    st = state.load(trip_id)
    it = itinerary.build(trip_id, pace=st["pace"], shape=st["shape"], day_overrides=state.overrides(st))
    if not it:
        raise HTTPException(404, "trip not found")
    it["booking_url"] = st.get("booking_url") or it["trip"].get("booking_url")
    name = f"OttoPilot-{it['trip']['city']}.ics".replace(" ", "-")
    return Response(pdf.ics(it), media_type="text/calendar",
                    headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/trips/{trip_id}/share")
def share_text(trip_id: int):
    """The itinerary as plain text, for texting or emailing."""
    from agent import pdf
    st = state.load(trip_id)
    it = itinerary.build(trip_id, pace=st["pace"], shape=st["shape"], day_overrides=state.overrides(st))
    if not it:
        raise HTTPException(404, "trip not found")
    return {"subject": f"My {it['trip']['city']} trip", "text": pdf.text(it)}


@router.post("/trips/{trip_id}/plan")
def plan(trip_id: int, body: PlanReq = PlanReq()):
    _trip(trip_id)
    if not any(i["item_type"] == "flight" for i in q.get_trip_items(trip_id)):
        raise HTTPException(400, "pick a flight first")
    out = loop.plan_trip(trip_id, body.pace)
    return {**out, "itinerary": itinerary_view(trip_id)}


@router.post("/trips/{trip_id}/days/{day}/replan")
def replan(trip_id: int, day: int, body: ReplanReq):
    _trip(trip_id)
    out = loop.replan_day(trip_id, day, body.request)
    return {**out, "itinerary": itinerary_view(trip_id)}


@router.post("/trips/{trip_id}/items/{item_id}/decide")
def decide(trip_id: int, item_id: int, body: Decision):
    """Accept keeps a stop. Decline removes it and Otto suggests a new one in the same spot."""
    _trip(trip_id)
    item = next((i for i in q.get_trip_items(trip_id) if i["item_id"] == item_id), None)
    if not item or item["item_type"] in ("flight", "hotel"):
        raise HTTPException(404, "no such stop")
    st = state.load(trip_id)
    decisions = st.setdefault("decisions", {})
    st["confirmed"] = False
    if body.decision == "decline":
        # Swapping a stop on a day they already confirmed reopens that day, so its "I'm good" button comes back
        # and a swap they don't accept gets dropped instead of sneaking in.
        st["days_done"] = [x for x in st.get("days_done", []) if x != (item["day_number"] or 1)]
    if body.decision == "accept":
        decisions[str(item_id)] = "accepted"
        state.save(trip_id, st)
        return {"reply": "", "itinerary": itinerary_view(trip_id)}
    if body.decision != "decline":
        raise HTTPException(400, "decision must be accept or decline")
    st.setdefault("declined", []).append(item["item_name"])
    decisions.pop(str(item_id), None)
    state.save(trip_id, st)
    q.remove_item(trip_id, item_id)
    before = {i["item_id"] for i in q.get_trip_items(trip_id)}
    out = loop.replace_item(trip_id, item, st["declined"])
    # Remember which stops are Otto's swaps, so "I'm good" can skip any the traveler never said yes to.
    st = state.load(trip_id)
    new = [i["item_id"] for i in q.get_trip_items(trip_id) if i["item_id"] not in before]
    st.setdefault("swaps", []).extend(new)
    state.save(trip_id, st)
    return {**out, "itinerary": itinerary_view(trip_id)}


def _settle(trip_id, st, day=None):
    """Confirming keeps what the traveler kept. A swap Otto suggested that they never accepted is dropped,
    not added anyway; every other stop they didn't touch counts as accepted."""
    decisions, swaps = st.setdefault("decisions", {}), set(st.get("swaps", []))
    for i in q.get_trip_items(trip_id):
        if i["item_type"] in ("flight", "hotel") or (day is not None and (i["day_number"] or 1) != day):
            continue
        if decisions.get(str(i["item_id"])) == "accepted":
            continue
        if i["item_id"] in swaps:
            q.remove_item(trip_id, i["item_id"])
        else:
            decisions[str(i["item_id"])] = "accepted"


@router.post("/trips/{trip_id}/items/{item_id}/done")
def mark_done(trip_id: int, item_id: int, body: Done):
    """The trip checklist: ticked off once they've flown, checked in, or actually gone to a stop."""
    _trip(trip_id)
    st = state.load(trip_id)
    done = set(st.get("done_items", []))
    (done.add if body.done else done.discard)(item_id)
    st["done_items"] = sorted(done)
    state.save(trip_id, st)
    return {"done_items": st["done_items"]}


@router.post("/trips/{trip_id}/confirm")
def confirm(trip_id: int):
    """"I'm good with this itinerary": keep every stop that's left and mark the trip planned."""
    _trip(trip_id)
    st = state.load(trip_id)
    _settle(trip_id, st)
    st["confirmed"] = True
    st["days_done"] = sorted({i["day_number"] or 1 for i in q.get_trip_items(trip_id)} | set(st.get("days_done", [])))
    state.save(trip_id, st)
    q.finalize_trip(trip_id, st.get("booking_url") or "")
    return {"itinerary": itinerary_view(trip_id)}


@router.post("/trips/{trip_id}/days/{day}/confirm")
def confirm_day(trip_id: int, day: int):
    """"I'm good with Day N": keep that day's stops. The next day shows up after this; the last one finishes the trip."""
    t = _trip(trip_id)
    st = state.load(trip_id)
    _settle(trip_id, st, day)
    done = set(st.get("days_done", [])) | {day}
    st["days_done"] = sorted(done)
    num_days = len(itinerary.build(trip_id).get("days", [])) or 1
    if done >= set(range(1, num_days + 1)):
        st["confirmed"] = True
        state.save(trip_id, st)
        q.finalize_trip(trip_id, st.get("booking_url") or "")
    else:
        state.save(trip_id, st)
    return {"itinerary": itinerary_view(trip_id)}


@router.post("/trips/{trip_id}/chat")
def chat(trip_id: int, body: ChatReq):
    _trip(trip_id)
    out = loop.chat(body.user_id, trip_id, body.message)
    return {**out, "itinerary": itinerary_view(trip_id)}


class Kickoff(BaseModel):
    user_id: int


@router.post("/trips/{trip_id}/kickoff")
def kickoff(trip_id: int, body: Kickoff):
    """Otto speaks first: greets the traveler and asks what it needs before planning."""
    _trip(trip_id)
    out = loop.kickoff(body.user_id, trip_id)
    return {**out, "itinerary": itinerary_view(trip_id)}


@router.get("/trips/{trip_id}/messages")
def trip_messages(trip_id: int):
    """This trip's chat with Otto, oldest first, so a reopened trip shows its conversation."""
    t = _trip(trip_id)
    return [m for m in q.get_messages(t["user_id"]) if m.get("trip_id") == trip_id]


@router.get("/trips/{trip_id}/pdf")
def trip_pdf(trip_id: int):
    """The trip as a PDF; opens in the browser's PDF viewer (inline), with a download button there."""
    from fastapi.responses import Response
    from agent import pdf
    st = state.load(trip_id)
    it = itinerary.build(trip_id, pace=st["pace"], shape=st["shape"], day_overrides=state.overrides(st))
    if not it:
        raise HTTPException(404, "trip not found")
    name = f"OttoPilot-{it['trip']['city']}-{str(it['trip']['start_date'])[:10]}.pdf".replace(" ", "-")
    return Response(pdf.build(it), media_type="application/pdf",
                    headers={"Content-Disposition": f'inline; filename="{name}"'})


@router.get("/trips/{trip_id}/itinerary")
def itinerary_view(trip_id: int):
    st = state.load(trip_id)
    it = itinerary.build(trip_id, pace=st["pace"], shape=st["shape"], day_overrides=state.overrides(st))
    if not it:
        raise HTTPException(404, "trip not found")
    it["booking_url"] = st.get("booking_url")
    pending = st.get("pending")
    if pending and pending["kind"] != "flight":
        city = (it.get("trip") or {}).get("city") or ""
        for o in pending["options"]:
            # Only real listings (from find_hotels) get photos. A stock photo looked up by an invented
            # name is usually the wrong place, so suggested stays show a plain card instead.
            if not o.get("real") and pending["kind"] != "hotel":
                o["image"] = images.photo(o["name"], city)
    it["pending"] = pending
    # The traveler's flight picks, for the big "Your flight" cards in the chat.
    legs = [i for d in it["days"] for i in d["items"] if i["item_type"] == "flight"]
    out = st.get("outbound")
    it["flight_picks"] = {
        "there": out and {k: out.get(k) for k in ("airline", "stops", "from", "to", "departure_time", "arrival_time",
                                                   "duration_hours", "first_day", "price")},
        "back": next((dict(r, leg="back") for r in st.get("return_options", []) if legs and r["departure_time"] ==
                      next((i["departure_time"] for i in legs if "(back)" in i["item_name"]), None)), None),
        "booked": bool(legs),
    }
    # Once flights are set, the app (not Otto) asks hotel or BnB and lists real places.
    it["stay"] = next(({"name": i["item_name"], "cost": i["cost"], "link": i.get("link")}
                       for d in it["days"] for i in d["items"] if i["item_type"] == "hotel"), None)
    it["stay_kind"] = st.get("stay_kind")
    opts = st.get("price_options", {})
    decisions = st.get("decisions", {})
    done_items = set(st.get("done_items", []))
    days_done = set(st.get("days_done", []))
    # Days show one at a time: everything up to the first day that isn't confirmed yet.
    it["shown_through"] = next((d["day_number"] for d in it["days"] if d["day_number"] not in days_done),
                               len(it["days"]))
    for d in it["days"]:
        d["confirmed"] = d["day_number"] in days_done
        for i in d["items"]:
            i["price_options"] = opts.get(str(i.get("item_id")), [])
            i["decision"] = decisions.get(str(i.get("item_id")))
            i["done"] = i.get("item_id") in done_items
    it["confirmed"] = bool(st.get("confirmed"))
    images.attach(it)
    geo.attach(it)
    t = it["trip"]
    wx = weather.daily(*it["center"], t["start_date"], t["end_date"]) if it.get("center") and t.get("start_date") else []
    for d, w in zip(it["days"], wx):
        d["weather"] = w
    return it


@router.get("/trips/{trip_id}/steps")
def steps(trip_id: int, after: int = 0):
    """t.o's reasoning panel polls this: GET /agent/trips/5/steps?after=12"""
    return q.get_steps(trip_id, after)


@router.post("/trips/{trip_id}/finalize")
def finalize(trip_id: int):
    st = state.load(trip_id)
    q.finalize_trip(trip_id, st.get("booking_url") or "")
    return {"status": "planned"}


app = FastAPI(title="OttoPilot agent")
app.include_router(router)


# Production (Render): one server runs the API and serves the built website from ../dist.
_DIST = os.path.join(os.path.dirname(__file__), "..", "..", "dist")
if os.path.isdir(_DIST):
    from fastapi.responses import FileResponse
    from fastapi.staticfiles import StaticFiles

    app.mount("/assets", StaticFiles(directory=os.path.join(_DIST, "assets")), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def _site(path: str):
        f = os.path.join(_DIST, path)
        return FileResponse(f if path and os.path.isfile(f) else os.path.join(_DIST, "index.html"))


if os.environ.get("OTTO_SEED_DEMO") == "1":
    # The server's disk resets on each deploy, so rebuild the demo account on startup.
    import runpy
    runpy.run_path(os.path.join(os.path.dirname(__file__), "..", "seed_demo.py"))
