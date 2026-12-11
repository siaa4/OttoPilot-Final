"""Placeholder versions of jj's tools (activities, food, weather) so the agent loop
runs end-to-end before jj's real ones exist.

jj: to plug yours in, keep the same tool names and call
    from agent.tools import register_tool
    register_tool("find_activities", "...", {...schema...}, your_handler)
after `import agent.tools`. Handler signature: handler(trip_id, **args) -> dict.
Return a list of places with name, description, estimated cost (USD), address, link.
"""
from agent.db import q
from agent.tools import register_tool


def _fallback(kind):
    def handler(trip_id, query="", max_cost=None):
        t = q.get_trip(trip_id)
        return {
            "source": "fallback",
            "results": [],
            "note": (f"Live {kind} search isn't connected yet. Suggest real, well-known {kind} in "
                     f"{t['city']} that fit the '{t['vibe']}' vibe"
                     f"{f' and cost at most ${max_cost}' if max_cost else ''}. "
                     "Use conservative (slightly high) cost estimates and real addresses."),
        }
    return handler


SCHEMA = lambda: {"query": {"type": "string", "description": "what to look for", "optional": True},  # noqa: E731
                  "max_cost": {"type": "number", "optional": True}}

register_tool("find_activities", "Find activities/attractions in the destination.", SCHEMA(), _fallback("activities"))
register_tool("find_restaurants", "Find restaurants in the destination.", SCHEMA(), _fallback("restaurants"))
def _find_stays(trip_id, kind="hotel", query="", max_cost=None):
    """Real listings when SERPAPI_KEY is set (saved so show_options can show them by option_id)."""
    from agent import stays, state
    from agent.tools import _money
    t = q.get_trip(trip_id)
    left = _money(trip_id)["remaining"]
    cap = min(x for x in (max_cost, left) if x) if (max_cost or left) else None
    found = stays.search(t["city"], t.get("country"), t["start_date"], t["end_date"], kind, cap)
    if not found:
        return _fallback("BnB-style apartments and guesthouses" if kind == "bnb" else "hotels")(trip_id, query, max_cost)
    st = state.load(trip_id)
    st["stay_options"] = found
    state.save(trip_id, st)
    return {"source": "google_hotels", "results": [{k: s[k] for k in ("option_id", "name", "type", "price", "nightly",
            "rating", "reviews", "area", "link")} for s in found],
            "note": "Real listings with live prices for the trip dates (price = whole stay). Show 6 of them with "
                    "show_options kind=hotel, options=[{option_id}], picking a spread of prices. When they pick one, "
                    "add it with its real name, price and link."}


register_tool("find_hotels", "Find real places to stay for the trip dates. kind: 'hotel' or 'bnb' (Airbnb-style "
              "vacation rentals). Returns option_ids to pass to show_options.",
              {"kind": {"type": "string", "enum": ["hotel", "bnb"]}, **SCHEMA()}, _find_stays)
