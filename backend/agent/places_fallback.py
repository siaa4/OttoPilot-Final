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
register_tool("find_hotels", "Find places to stay in the destination.", SCHEMA(), _fallback("hotels"))
