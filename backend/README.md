# OttoPilot — agent (Rori)

Agent loop, flights, itinerary builder, re-planning for OttoPilot.

## What's different from Expedia-style planners
- **Two budgets, not one.** Money comes from the DB (the model never does the math), and every day also has an **energy budget**. Hikes and day trips cost more energy than a garden walk. The DB rejects anything over the money budget, and the agent rejects activities that would make a day too tiring.
- **The flight shapes the trip.** Each flight option has a `trip_shape`. If you land at 9pm, Day 1 is an `evening-only` soft landing. If your return flight leaves at 7am, nothing is planned on the last day.
- **Re-planning changes the cap, not just the list.** "Make Day 3 chill" lowers Day 3's energy cap, removes only what has to go, and rebuilds the day. Other days aren't touched.
- **Visible thinking.** Otto logs short `think` steps (trade-offs, savings) to `agent_steps` for the reasoning panel.

## Run
```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # add ANTHROPIC_API_KEY
.venv/bin/python -m pytest -q tests          # no API key needed (fake Claude)
.venv/bin/uvicorn agent.api:app --reload     # docs at http://127.0.0.1:8000/docs
```

## Endpoints (`/agent/...`)
| Method | Path | Who uses it |
|---|---|---|
| POST | `/trips/{id}/flights/search` `{max_price?}` | Sia (flight cards) |
| POST | `/trips/{id}/flights/select` `{option_id}` | Sia |
| POST | `/trips/{id}/plan` `{pace: chill\|balanced\|packed}` | Sia |
| POST | `/trips/{id}/days/{day}/replan` `{request}` | Sia (trip timeline) |
| POST | `/trips/{id}/chat` `{user_id, message}` | Sia (chat) |
| GET | `/trips/{id}/itinerary` | Sia, t.o (map/PDF), Enzo (PDF) |
| GET | `/trips/{id}/steps?after=N` | t.o (reasoning panel, poll it) |
| POST | `/trips/{id}/finalize` | share screen |

## Hooking into the team
- **Enzo:** `app.include_router(agent.api.router)`, then set `OTTO_DB=real` so it imports your `trip_queries.py`. `devdb/trip_queries.py` is a SQLite copy with the same 21 method signatures, for local testing only. Agent-only state (pace, flight shape, energy overrides) is stored in `.otto_state/`. A `pace` column and a `trip_shape` column on `trips` would let us move it into the DB.
- **jj:** register real `find_activities`, `find_restaurants`, `find_hotels` (and weather) with `agent.tools.register_tool`. See `agent/places_fallback.py` for the shape. Until then, Otto suggests well-known places from its own knowledge.
