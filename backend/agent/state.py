"""Agent-side trip state that has no column in the team schema:
pace, the chosen flight's trip_shape, last flight search, per-day energy overrides.
Stored as a small JSON file per trip so it survives server restarts."""
import json
import os

DIR = os.environ.get("OTTO_STATE_DIR", os.path.join(os.path.dirname(__file__), "..", ".otto_state"))


def _path(trip_id):
    os.makedirs(DIR, exist_ok=True)
    return os.path.join(DIR, f"trip_{trip_id}.json")


def load(trip_id) -> dict:
    try:
        with open(_path(trip_id)) as f:
            return json.load(f)
    except FileNotFoundError:
        return {"pace": "balanced", "shape": None, "flight_options": [], "day_overrides": {}}


def save(trip_id, st: dict):
    with open(_path(trip_id), "w") as f:
        json.dump(st, f, indent=1)


def overrides(st) -> dict:
    return {int(k): v for k, v in st.get("day_overrides", {}).items()}
