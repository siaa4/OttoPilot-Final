"""
food_tool.py - Finds places to eat.

Very similar to ActivityTool, but adds meal type and dietary needs.
"""

from .base_tool import BaseTool
from .places_client import GooglePlacesClient
from .scoring import VibeScorer, ValueScorer, score_and_rank


class FoodTool(BaseTool):

    name = "search_food"
    description = (
        "Search for restaurants, cafes, bakeries and markets at the trip "
        "destination. Results include estimated cost per person, vibe_score "
        "and value_score. Use it for breakfast, lunch, dinner or snacks, "
        "ideally near that day's activities."
    )
    input_schema = {
        "type": "object",
        "properties": {
            "cuisine": {
                "type": "string",
                "description": "Type of food, e.g. 'seafood', 'local Portuguese', 'pastries'.",
            },
            "meal": {
                "type": "string",
                "enum": ["breakfast", "lunch", "dinner", "snack"],
            },
            "neighborhood": {
                "type": "string",
                "description": "Area to search in (use the area of nearby activities).",
            },
            "dietary": {
                "type": "string",
                "description": "Optional dietary need, e.g. 'vegetarian', 'halal', 'gluten free'.",
            },
            "max_cost": {
                "type": "number",
                "description": "Optional max cost per person in USD.",
            },
        },
        "required": ["meal"],
    }

    def __init__(self, trip, places_client=None):
        self.trip = trip
        self.places = places_client or GooglePlacesClient()

    def run(self, meal, cuisine=None, neighborhood=None, dietary=None, max_cost=None):
        # Build a natural search like "vegetarian seafood dinner in Alfama, Lisbon"
        parts = []
        if dietary:
            parts.append(dietary)
        parts.append(cuisine or "best local")
        parts.append(f"{meal} restaurant" if meal != "snack" else "snack cafe")
        search_text = " ".join(parts)
        if neighborhood:
            search_text += f" in {neighborhood}"
        search_text += f", {self.trip.destination}"

        places = self.places.search(search_text, category="food")

        if max_cost is not None:
            places = [p for p in places if p.est_cost <= max_cost]

        vibe = VibeScorer(self.trip.vibes)
        value = ValueScorer(self.trip.budget_remaining,
                            self.trip.days_remaining(), self.trip.travelers)
       
        places = score_and_rank(places, vibe, value, sort_by="value_score")

        return {
            "search": search_text,
            "budget_remaining": self.trip.budget_remaining,
            "results": [p.to_dict() for p in places],
        }
