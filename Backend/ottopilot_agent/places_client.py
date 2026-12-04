

import os
import requests

from .models import Place

SEARCH_URL = "https://places.googleapis.com/v1/places:searchText"

# Only ask Google for the fields we use (cheaper and faster).
FIELD_MASK = ",".join([
    "places.displayName",
    "places.formattedAddress",
    "places.rating",
    "places.userRatingCount",
    "places.priceLevel",
    "places.location",
    "places.types",
])

# Google returns price as words. We turn them into a number 0-4.
PRICE_WORD_TO_LEVEL = {
    "PRICE_LEVEL_FREE": 0,
    "PRICE_LEVEL_INEXPENSIVE": 1,
    "PRICE_LEVEL_MODERATE": 2,
    "PRICE_LEVEL_EXPENSIVE": 3,
    "PRICE_LEVEL_VERY_EXPENSIVE": 4,
}

# Rough USD per person for each level. Google does not give real prices,
# so these are our estimates. Tweak them as a team!
FOOD_COST_BY_LEVEL = {0: 0, 1: 12, 2: 25, 3: 50, 4: 90}
ACTIVITY_COST_BY_LEVEL = {0: 0, 1: 10, 2: 25, 3: 50, 4: 100}


class GooglePlacesClient:

    def __init__(self, api_key=None):
        # Use the key passed in, otherwise read it from the environment.
        self.api_key = api_key or os.getenv("GOOGLE_PLACES_API_KEY")
        self.mock_mode = not self.api_key

    def search(self, query, category, max_results=8):
        """Search Google Places and return a list of Place objects."""
        if self.mock_mode:
            return self._fake_results(query, category, max_results)

        response = requests.post(
            SEARCH_URL,
            headers={
                "Content-Type": "application/json",
                "X-Goog-Api-Key": self.api_key,
                "X-Goog-FieldMask": FIELD_MASK,
            },
            json={"textQuery": query, "maxResultCount": max_results},
            timeout=10,
        )
        response.raise_for_status()   # throws an exception on 4xx / 5xx
        raw_places = response.json().get("places", [])

        return [self._to_place(raw, category) for raw in raw_places]

    def _to_place(self, raw, category):
       
        price_word = raw.get("priceLevel", "PRICE_LEVEL_MODERATE")
        level = PRICE_WORD_TO_LEVEL.get(price_word, 2)
        cost_table = FOOD_COST_BY_LEVEL if category == "food" else ACTIVITY_COST_BY_LEVEL
        location = raw.get("location", {})

        return Place(
            name=raw.get("displayName", {}).get("text", "Unknown"),
            address=raw.get("formattedAddress", ""),
            category=category,
            rating=raw.get("rating", 0.0),
            review_count=raw.get("userRatingCount", 0),
            price_level=level,
            est_cost=cost_table[level],
            lat=location.get("latitude", 0.0),
            lng=location.get("longitude", 0.0),
            types=raw.get("types", []),
        )

    def _fake_results(self, query, category, max_results):
        """Pretend data for testing without an API key."""
        if category == "food":
            samples = [
                ("Tasca do Bairro", 4.7, 1200, 1, ["restaurant", "portuguese_restaurant"]),
                ("Mercado Food Hall", 4.5, 8000, 2, ["food_court", "market"]),
                ("Chef's Table Lisboa", 4.8, 650, 4, ["fine_dining_restaurant"]),
                ("Pastelaria Doce", 4.6, 3000, 1, ["bakery", "cafe"]),
                ("Rooftop Bar Vista", 4.2, 900, 3, ["bar", "night_club"]),
            ]
            cost_table = FOOD_COST_BY_LEVEL
        else:
            samples = [
                ("City Castle", 4.6, 50000, 2, ["tourist_attraction", "historical_landmark"]),
                ("Riverside Park", 4.5, 9000, 0, ["park", "hiking_area"]),
                ("Modern Art Museum", 4.4, 7000, 2, ["museum", "art_gallery"]),
                ("Old Town Walking Tour", 4.9, 2500, 1, ["tour", "tourist_attraction"]),
                ("Surf Lesson Beach", 4.7, 800, 3, ["beach", "sports_activity"]),
            ]
            cost_table = ACTIVITY_COST_BY_LEVEL

        places = []
        for i, (name, rating, reviews, level, types) in enumerate(samples[:max_results]):
            places.append(Place(
                name=name, address=f"{i + 1} Example St ({query})", category=category,
                rating=rating, review_count=reviews, price_level=level,
                est_cost=cost_table[level], lat=38.71 + i * 0.01, lng=-9.14 - i * 0.01,
                types=types,
            ))
        return places
