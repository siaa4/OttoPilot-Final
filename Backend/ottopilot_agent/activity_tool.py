"""
activity_tool.py - Finds things to do (museums, tours, parks, beaches...).

JAVA COMPARISON:
    class ActivityTool(BaseTool)  ==  class ActivityTool extends BaseTool
    super().__init__()            ==  super();
    self                          ==  this
"""

from .base_tool import BaseTool
from .places_client import GooglePlacesClient
from .scoring import VibeScorer, ValueScorer, score_and_rank


class ActivityTool(BaseTool):

    name = "search_activities"
    description = (
        "Search for activities and attractions at the trip destination "
        "(museums, tours, parks, beaches, landmarks, nightlife). Each result "
        "comes with an estimated cost per person, a vibe_score (match to the "
        "traveler's interests) and a value_score (quality per dollar). "
        "Use indoor=true on rainy days."
    )
    # JSON Schema: tells Claude what inputs it is allowed to send.
    input_schema = {
        "type": "object",
        "properties": {
            "query": {
                "type": "string",
                "description": "What to look for, e.g. 'street art tour' or 'beaches'.",
            },
            "neighborhood": {
                "type": "string",
                "description": "Optional area of the city to search in.",
            },
            "indoor": {
                "type": "boolean",
                "description": "If true, only look for indoor activities.",
            },
            "max_cost": {
                "type": "number",
                "description": "Optional max cost per person in USD.",
            },
        },
        "required": ["query"],
    }

    def __init__(self, trip, places_client=None):
        self.trip = trip   # the shared TripContext object
        self.places = places_client or GooglePlacesClient()

    def run(self, query, neighborhood=None, indoor=False, max_cost=None):
        # 1. Build the search text, e.g. "indoor museums in Alfama, Lisbon"
        search_text = query
        if indoor:
            search_text = "indoor " + search_text
        if neighborhood:
            search_text += f" in {neighborhood}"
        search_text += f", {self.trip.destination}"

        # 2. Ask Google
        places = self.places.search(search_text, category="activity")

        # 3. Drop anything over the price limit
        if max_cost is not None:
            places = [p for p in places if p.est_cost <= max_cost]

        # 4. Score and sort (best vibe first)
        vibe = VibeScorer(self.trip.vibes)
        value = ValueScorer(self.trip.budget_remaining,
                            self.trip.days_remaining(), self.trip.travelers)
        places = score_and_rank(places, vibe, value, sort_by="vibe_score")

        # 5. Return plain dicts so it can be turned into JSON for Claude
        return {
            "search": search_text,
            "budget_remaining": self.trip.budget_remaining,
            "results": [p.to_dict() for p in places],
        }
