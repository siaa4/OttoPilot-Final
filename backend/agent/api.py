"""FastAPI routes for the agent. Enzo mounts this in the main app:

    from agent.api import router as agent_router
    app.include_router(agent_router)

Run standalone for testing:  uvicorn agent.api:app --reload
"""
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
    opts = st.get("price_options", {})
    for d in it["days"]:
        for i in d["items"]:
            i["price_options"] = opts.get(str(i.get("item_id")), [])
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
