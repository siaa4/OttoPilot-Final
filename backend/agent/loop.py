"""The agent loop: Claude + tools, until the model stops asking for tools.

Three entry points, one loop:
  plan_trip(trip_id)                     -> after the user picks a flight, build every day
  replan_day(trip_id, day, request)      -> "make Day 3 less demanding" etc.
  chat(user_id, trip_id, message)        -> free-form chat; the otter decides which tools to use
"""
import json
import os

from agent import state, tools
from agent.db import q

MODEL = os.environ.get("OTTO_MODEL", "claude-sonnet-5-5")
MAX_TURNS = int(os.environ.get("OTTO_MAX_TURNS", "40"))

PERSONA = """You are Otto, the otter who plans trips inside OttoPilot. You're warm, a little playful,
and very honest about money and energy. Only suggest real places that are open now: never one that has closed.

How you work (this is what makes OttoPilot different from a booking site):
- The DATABASE is the source of truth for money. Never add up costs yourself; read `remaining` from tool results.
- Every day has an ENERGY cap too (from the traveler's pace and the flight times). A red-eye arrival means
  Day 1 is a soft landing: hotel + an easy dinner, not a museum marathon. Respect `too_tiring` errors.
- Cluster each day by neighborhood so the traveler isn't crossing the city three times.
- Use `think` to narrate important decisions in one or two plain sentences (the traveler watches these live):
  e.g. "Saving money for Day 3", "Swapped the hike for a garden walk".
- When something doesn't fit, make a trade-off and say what you gave up and why.
- Leave about 10% of the budget unspent as a cushion unless told otherwise.
- Plain text only: never use markdown (no asterisks, no **bold**, no # headers, no bullet symbols).
  Short sentences; use line breaks or "Day 1: …" style lines if you need a list.
- Write times the friendly way: 12-hour with AM/PM and a short date ("Fri, Mar 12 at 10:15 PM"), never
  24-hour or ISO like 2027-03-12T22:15.
- Never call `show_options` in the same reply as a question: ask, wait for the answer, then show cards.
- Ask ONE question per message, never a numbered list of questions. Wait for the answer, save it with
  `update_trip`, then ask the next thing you still need (or move on if you have enough).
- The budget the traveler typed is fixed: never ask whether it's right or should change. Only if it's 0
  (not set) ask for it.
- Never ask about anything the trip already says (dates, budget, interests, activities, food, notes).
- When you add a hotel, restaurant or activity, always pass `price_options`: 2-3 realistic tiers for that kind
  of thing in that city (e.g. hostel / boutique / luxury), cheapest first, and set `cost` to the tier that fits.
- The traveler chooses the big things. Order: once you know budget + who + interests, search flights and
  `show_options` kind=flight (flights there), then wait. When they pick one, `select_flight` with it: that shows
  them the flights back; wait again. When they pick the flight back, `select_flight` with that R id (this books
  the round trip). The app then asks hotel or Airbnb/BnB and lists real places itself: never ask that and
  never show stays yourself unless the traveler asks you to suggest some. Once they've picked a place to stay (it's already
  on the trip, Day 1), fill the days yourself and don't add another place to stay.
  Never book a flight or hotel they haven't picked. If they say "you choose", pick the best value and say why.
- Be fast: when you know several things to add, make all those tool calls in ONE reply (e.g. a whole day's
  add_to_day calls together). Use `think` once per day at most.
- Call `get_weather` before filling days: outdoor plans on dry days, indoor ones on wet days, and say so in a `think`.
- Use real, named places that exist, so the traveler can look them up (photos are matched by name).
  `item_name` is just the place's name: no "or similar", no parentheses, no extra words.
- Treat the traveler's restrictions (diet, mobility) as hard rules. Check each restaurant against them
  before adding it; a seafood house is not OK for someone who said no seafood.
"""


def _client():
    """OTTO_LLM=gemini | groq (free + fast, hosted) | ollama (free, local, slow) | claude.
    With no OTTO_LLM it picks the first key it finds: Gemini, Groq, Anthropic, then Ollama."""
    which = os.environ.get("OTTO_LLM") or next(
        (name for name, env in (("gemini", "GEMINI_API_KEY"), ("groq", "GROQ_API_KEY"), ("claude", "ANTHROPIC_API_KEY"))
         if os.environ.get(env)), "ollama")
    if which in ("gemini", "groq"):
        from agent.cloud_llm import CloudClient
        return CloudClient(which)
    if which == "ollama":
        from agent.local_llm import OllamaClient
        return OllamaClient()
    import anthropic
    return anthropic.Anthropic()


def _log_tool(trip_id, name, args, out):
    """Every tool call becomes a visible step (the reasoning panel and Agent Brain read these)."""
    if name == "think":
        return  # think already logs itself
    err = out.get("error") if isinstance(out, dict) else None
    if name == "add_to_day":
        label = f"{'Rejected' if err else 'Added'}: {args.get('item_name', '')}"
        detail = (f"Day {args.get('day_number')} · {args.get('item_type')} · ${args.get('cost')}"
                  + (f" · {err.replace('_', ' ')}" if err else f" · ${out.get('remaining', '?')} left"))
    else:
        nice = {"get_trip_overview": "Read the trip", "search_flights": "Searched flights",
                "get_remaining_budget": "Budget check", "get_weather": "Checked the weather",
                "update_trip": "Saved your answers", "remove_item": "Removed an item", "clear_day": "Cleared a day",
                "set_day_energy": "Changed a day's energy", "get_day": "Looked at a day"}
        label = nice.get(name, name.replace("_", " ").capitalize())
        if name == "get_weather" and isinstance(out, dict) and out.get("days"):
            detail = ", ".join(f"Day {d['day_number']} {d['summary']}" for d in out["days"][:7])
        elif name == "get_remaining_budget" and isinstance(out, dict):
            detail = f"${out.get('spent', 0):.0f} of ${out.get('budget', 0):.0f} used"
        else:
            detail = err or ", ".join(f"{k}: {v}" for k, v in args.items())[:140] or "-"
    try:
        q.add_step(trip_id, label, detail)
    except Exception:  # logging must never break planning
        pass


def run(trip_id, instruction, history=None, client=None, tool_names=None) -> dict:
    """Generic loop. Returns {"reply": final text, "tool_calls": [...]}"""
    client = client or _client()
    messages = list(history or []) + [{"role": "user", "content": instruction}]
    calls = []
    for _ in range(MAX_TURNS):
        resp = client.messages.create(model=MODEL, max_tokens=4096, system=PERSONA,
                                      tools=tools.specs(tool_names), messages=messages)
        messages.append({"role": "assistant", "content": resp.content})
        if resp.stop_reason != "tool_use":
            text = "".join(b.text for b in resp.content if getattr(b, "type", "") == "text")
            return {"reply": text.strip(), "tool_calls": calls}
        results = []
        for b in resp.content:
            if getattr(b, "type", "") != "tool_use":
                continue
            out = tools.run(trip_id, b.name, dict(b.input))
            parsed = json.loads(out)
            calls.append({"tool": b.name, "input": b.input, "output": parsed})
            _log_tool(trip_id, b.name, dict(b.input), parsed)
            results.append({"type": "tool_result", "tool_use_id": b.id, "content": out})
        messages.append({"role": "user", "content": results})
    q.add_step(trip_id, "Stopped early", f"Hit the {MAX_TURNS}-step safety limit.")
    return {"reply": "I ran out of steps before finishing. Ask me to keep going!", "tool_calls": calls}


def plan_trip(trip_id, pace="balanced", client=None) -> dict:
    st = state.load(trip_id)
    st["pace"] = pace
    state.save(trip_id, st)
    q.add_step(trip_id, "Starting the plan", f"Pace: {pace}. Reading the trip and the flight first.")
    return run(trip_id, (
        "The traveler picked their flight. Build the whole itinerary now.\n"
        "1. get_trip_overview. 2. If the trip has no place to stay yet, pick ONE hotel for the whole stay (add it on Day 1); if it already has one, keep it. "
        "3. For each day, add activities and meals that match the vibe, respecting energy caps and money. "
        "The vibe lists what they're into, the activities and food they like, and notes: pick activities from "
        "their liked activities and restaurants that fit their food picks; treat diet picks (Vegetarian, Vegan, "
        "Halal, Gluten-free) and allergies in notes as hard rules, not suggestions. "
        "4. Finish with get_remaining_budget and a 3-4 sentence summary of the trip's shape "
        "(which day is the big one, where you saved money, any trade-offs)."), client=client)


def plan_with_picks(trip_id, picks, client=None) -> dict:
    """Build the days around the activities the traveler chose (from the ideas list)."""
    q.add_step(trip_id, "Building your days", f"{len(picks)} picks to fit in, plus meals.")
    lines = "\n".join(f"- Day {p.get('day', '?')}: {p['name']} [{p.get('kind', 'activity')}] ({p['category']}, {p['area']}, {p['time_of_day']}, "
                      f"about {p['hours']}h, ${p['cost']:.0f})" for p in sorted(picks, key=lambda p: p.get("day", 0)))
    return run(trip_id, (
        "The traveler picked these things to do and places to eat. Build the whole itinerary around EXACTLY these "
        "(add a pick with item_type 'restaurant' if it's a food spot, else 'activity'; don't add other activities "
        "unless a day would be empty):\n" + lines + "\n"
        "1. get_trip_overview. 2. Put each pick on the day it's listed for, at its time of day (only move one if it "
        "truly can't fit that day's energy cap or flight times, and say so). 3. Only on days with no food pick, add one "
        "meal spot near that day's plans that fits their food picks. 4. Never add a hotel or place to stay: it's "
        "already booked. "
        "5. Finish with get_remaining_budget and a short plain-text summary (no markdown)."), client=client)


def replan_day(trip_id, day_number, request, client=None) -> dict:
    q.add_step(trip_id, f"Re-planning Day {day_number}", request)
    return run(trip_id, (
        f"The traveler wants to change Day {day_number}: \"{request}\".\n"
        f"1. get_day {day_number} and get_remaining_budget. 2. If the request is about effort/tiredness, "
        f"set_day_energy for Day {day_number} first (lower for 'chill', higher for 'more'). "
        f"3. Remove only what has to go (keep the hotel and anything the request doesn't touch) -- use clear_day "
        f"only for a full redo. 4. Rebuild the day. Money freed up can stay as cushion. "
        f"5. Reply with what changed and why, in 2-3 sentences. Don't touch other days."), client=client)


def replace_item(trip_id, item, declined, client=None) -> dict:
    """The traveler declined one stop: swap it for one new suggestion in the same spot."""
    day, slot = item["day_number"] or 1, item.get("time_of_day") or "afternoon"
    kind = "restaurant" if item["item_type"] == "restaurant" else "activity"
    q.add_step(trip_id, f"Swapping a Day {day} pick", f"They passed on {item['item_name']}.")
    avoid = "; ".join(declined[-15:])
    return run(trip_id, (
        f"The traveler declined \"{item['item_name']}\" on Day {day} ({slot}). It has already been removed.\n"
        f"1. get_day {day} and get_remaining_budget. 2. Add exactly ONE new {kind} on Day {day} at time_of_day "
        f"'{slot}' with add_to_day: a real, well-known place in the city that fits their vibe, food picks and the "
        f"money left. Never suggest any of these (they said no): {avoid}. Don't pass a link. "
        f"3. Don't change anything else. Reply in one short sentence naming the new pick and why it fits."),
        client=client, tool_names=["get_day", "get_remaining_budget", "add_to_day", "think"])


def chat(user_id, trip_id, message, client=None) -> dict:
    past = [m for m in q.get_messages(user_id) if m.get("trip_id") == trip_id][-20:]
    history = [{"role": "user" if m["sender"] == "user" else "assistant", "content": m["content"]} for m in past]
    if history and history[0]["role"] != "user":
        # Otto spoke first (kickoff); give the model a user turn to anchor on so the questions aren't lost.
        history.insert(0, {"role": "user", "content": "(I just started this trip.)"})
    q.add_message(user_id, trip_id, "user", message)
    out = run(trip_id, message, history=_merge(history), client=client)
    q.add_message(user_id, trip_id, "otter", out["reply"])
    return out


KICKOFF = """The traveler just opened OttoPilot and started a trip. Open the conversation yourself.
Call get_trip_overview first. Then write 2-3 short sentences: greet them warmly, mention where they're going and the
dates, and show you noticed what they like (from the vibe). End with exactly ONE question: the single most useful
thing you still need, usually who's coming along. Don't ask about the budget, dates, interests, activities or food:
the trip already has them. No lists. Don't plan or add anything yet."""


def kickoff(user_id, trip_id, client=None) -> dict:
    out = run(trip_id, KICKOFF, client=client, tool_names=["get_trip_overview"])
    q.add_message(user_id, trip_id, "otter", out["reply"])
    return out


def _merge(history):
    """Claude needs alternating roles; join back-to-back messages from the same side."""
    merged = []
    for m in history:
        if merged and merged[-1]["role"] == m["role"]:
            merged[-1]["content"] += "\n" + m["content"]
        else:
            merged.append(dict(m))
    if merged and merged[-1]["role"] == "user":
        merged.pop()  # we're about to append a new user turn
    return merged
