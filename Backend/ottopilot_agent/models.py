"""
models.py - The "data holder" classes for the agent.

"""

from dataclasses import dataclass, field, asdict


@dataclass
class Place:
    """One restaurant or activity returned by Google Places."""

    name: str
    address: str
    category: str              # "food" or "activity"
    rating: float = 0.0        # 1.0 - 5.0 stars (0 means "no rating")
    review_count: int = 0
    price_level: int = 2       # 0 = free ... 4 = very expensive
    est_cost: float = 0.0      # estimated cost PER PERSON in USD
    lat: float = 0.0
    lng: float = 0.0
    types: list = field(default_factory=list)   # e.g. ["museum", "tourist_attraction"]

    # These get filled in later by the scorers (scoring.py)
    vibe_score: float = 0.0    # 0-100: how well it matches what the user wants
    value_score: float = 0.0   # 0-100: how much quality you get per dollar

    def to_dict(self):
        """Turn the object into a plain dict so it can become JSON
        (for Claude, for FastAPI responses, or for the database)."""
        return asdict(self)


@dataclass
class TripContext:
    """What the agent knows about the trip. Every tool gets the SAME object,
    so when the budget changes, all tools see the new number right away
    (like passing the same object reference around in Java)."""

    destination: str
    start_date: str            # "2026-12-01"
    end_date: str              # "2026-12-05"
    vibes: list                # ["foodie", "cultural"]
    budget_total: float
    budget_remaining: float    #Keep this updated

    travelers: int = 1

    def days_remaining(self):
        from datetime import date
        start = date.fromisoformat(self.start_date)
        end = date.fromisoformat(self.end_date)
        return (end - start).days + 1


@dataclass
class WeatherDay:
    """Forecast for a single day."""

    date: str                  # "2026-12-03"
    high_c: float
    low_c: float
    rain_chance: int           # 0-100 percent
    summary: str               # "Clear", "Rain", etc.
    outdoor_friendly: bool   

    def to_dict(self):
        return asdict(self)
