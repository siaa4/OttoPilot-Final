"""End-to-end test with a scripted fake Claude (no API key needed)."""
import os
import tempfile
from types import SimpleNamespace as NS

tmp = tempfile.mkdtemp()
os.environ["OTTO_DEV_DB"] = os.path.join(tmp, "t.sqlite")
os.environ["OTTO_STATE_DIR"] = tmp
os.environ["SERPAPI_KEY"] = ""  # tests stay offline (mock flights, no Maps lookups) and don't use up API searches

from agent import loop, tools  # noqa: E402
from agent.db import q  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from agent.api import app  # noqa: E402


class FakeClaude:
    """Replays a list of tool calls, then a final text."""
    def __init__(self, calls, final="Done!"):
        self.script = [[c] for c in calls] + [None]
        self.final = final
        self.messages = self

    def create(self, **kw):
        step = self.script.pop(0)
        if step is None:
            return NS(stop_reason="end_turn", content=[NS(type="text", text=self.final)])
        name, args = step[0]
        return NS(stop_reason="tool_use", content=[NS(type="tool_use", id=f"t{len(self.script)}", name=name, input=args)])


def setup_trip(budget=900):
    uid = q.sign_up("Sam Rivera", f"sam{budget}@x.com", "pw")
    tid = q.create_trip(uid, "Portugal")
    q.save_trip_details(tid, "JFK", "Lisbon", "2027-03-12", "2027-03-14", budget, "foodie")
    return uid, tid


def test_full_flow():
    uid, tid = setup_trip()
    api = TestClient(app)
    opts = api.post(f"/agent/trips/{tid}/flights/search", json={}).json()["options"]
    assert opts and opts == sorted(opts, key=lambda o: o["price"])
    # Two steps: the flight there shows the flights back; picking one of those books the round trip.
    r = api.post(f"/agent/trips/{tid}/flights/select", json={"option_id": opts[0]["option_id"]}).json()
    backs = r["return_options"]
    assert backs and all(b["option_id"].startswith("R") for b in backs)
    r = api.post(f"/agent/trips/{tid}/flights/select", json={"option_id": backs[0]["option_id"]}).json()
    assert r["remaining"] == round(900 - backs[0]["price"], 2)
    legs = [i for i in q.get_trip_items(tid) if i["item_type"] == "flight"]
    assert [(i["day_number"], i["cost"]) for i in legs] == [(1, backs[0]["price"]), (3, 0)]

    fake = FakeClaude([
        ("think", {"label": "Soft landing", "detail": "Late arrival, keeping Day 1 light."}),
        ("add_to_day", {"day_number": 1, "item_type": "hotel", "item_name": "Memmo Alfama", "description": "rooftop",
                        "time_of_day": "evening", "cost": 120}),
        ("add_to_day", {"day_number": 2, "item_type": "activity", "item_name": "Day trip to Sintra",
                        "description": "palaces", "time_of_day": "morning", "cost": 60}),
        ("add_to_day", {"day_number": 2, "item_type": "restaurant", "item_name": "Time Out Market",
                        "description": "food hall", "time_of_day": "afternoon", "cost": 25}),
        ("add_to_day", {"day_number": 2, "item_type": "activity", "item_name": "Mega hike", "description": "",
                        "time_of_day": "afternoon", "cost": 10000}),
        ("get_remaining_budget", {}),
    ], final="Your Lisbon trip is ready.")
    out = loop.plan_trip(tid, "balanced", client=fake)
    assert out["reply"] == "Your Lisbon trip is ready."
    assert out["tool_calls"][4]["output"]["error"] in ("over_budget", "too_tiring")  # guarded by DB/energy
    it = api.get(f"/agent/trips/{tid}/itinerary").json()
    assert len(it["days"]) == 3 and it["remaining"] == round(900 - backs[0]["price"] - 205, 2)
    assert any(s["label"] == "Soft landing" for s in api.get(f"/agent/trips/{tid}/steps").json())

    # re-plan: chill Day 2 -> cap lowered, the day trip removed
    sintra = next(i for i in it["days"][1]["items"] if i["item_name"] == "Day trip to Sintra")
    fake2 = FakeClaude([("set_day_energy", {"day_number": 2, "energy_cap": 4}),
                        ("remove_item", {"item_id": sintra["item_id"]}),
                        ("add_to_day", {"day_number": 2, "item_type": "activity", "item_name": "Estrela garden walk",
                                        "description": "", "time_of_day": "morning", "cost": 0})],
                       final="Day 2 is chill now.")
    loop.replan_day(tid, 2, "make day 2 less demanding", client=fake2)
    day2 = api.get(f"/agent/trips/{tid}/itinerary").json()["days"][1]
    names = [i["item_name"] for i in day2["items"]]
    assert "Day trip to Sintra" not in names and "Estrela garden walk" in names
    assert day2["energy_cap"] == 4 and day2["energy"] <= 4

    # energy guard: a hike on the chill day is refused
    bad = tools.run(tid, "add_to_day", {"day_number": 2, "item_type": "activity", "item_name": "Big hike",
                                        "description": "", "time_of_day": "afternoon", "cost": 5})
    assert "too_tiring" in bad

    # chat persists both sides
    loop.chat(uid, tid, "how much is left?", client=FakeClaude([("get_remaining_budget", {})], final="About $X left."))
    assert [m["sender"] for m in q.get_messages(uid)] == ["user", "otter"]


def test_tool_specs_valid():
    for s in tools.specs():
        assert set(s["input_schema"]["required"]) <= set(s["input_schema"]["properties"])
