"""
scoring.py - The Vibe Score and the Value Score.

Why do this in Python instead of letting Claude guess?
    Same reason your report gives for the budget: plain code is predictable,
    testable and explainable. Claude decides WHAT to search for; Python
    decides HOW GOOD each result is with the same rules every time.

VIBE SCORE (0-100): "Does this place match the trip the user wants?"
    50% - do the place's Google types match the user's vibes?
    30% - how good is it (star rating)?
    20% - is it popular/trusted (number of reviews)?

VALUE SCORE (0-100): "How much quality do I get for my money?"
    50% - quality (rating, but only trusted if it has enough reviews)
    50% - affordability (cost compared to what is left in the budget)
"""

import math

# Each vibe the user can pick -> Google place types that fit that vibe.
VIBE_KEYWORDS = {
    "foodie":      ["restaurant", "market", "food_court", "bakery", "cafe",
                    "fine_dining_restaurant", "portuguese_restaurant", "wine_bar"],
    "adventurous": ["hiking_area", "sports_activity", "beach", "park",
                    "amusement_park", "national_park"],
    "cultural":    ["museum", "art_gallery", "historical_landmark",
                    "tourist_attraction", "church", "tour"],
    "relaxing":    ["park", "spa", "beach", "cafe", "garden"],
    "nightlife":   ["bar", "night_club", "wine_bar", "live_music_venue"],
    "family":      ["zoo", "aquarium", "amusement_park", "park", "museum"],
    "budget":      ["park", "market", "food_court", "bakery", "tour"],
}


class VibeScorer:

    def __init__(self, vibes):
        # Lowercase so "Foodie" and "foodie" both work.
        self.vibes = [v.lower() for v in vibes]

    def score(self, place):
        match = self._match_score(place)                 # 0.0 - 1.0
        quality = place.rating / 5.0                     # 0.0 - 1.0
        popularity = self._popularity(place.review_count)  # 0.0 - 1.0

        total = 0.5 * match + 0.3 * quality + 0.2 * popularity
        return round(total * 100, 1)

    def _match_score(self, place):
        """Fraction of the user's vibes this place fits."""
        if not self.vibes:
            return 0.5   # user picked nothing: treat everything as "neutral"

        matched = 0
        for vibe in self.vibes:
            keywords = VIBE_KEYWORDS.get(vibe, [vibe])   # unknown vibe: use the word itself
            # any(...) is True if at least one keyword appears in the place's types
            if any(keyword in place_type for keyword in keywords for place_type in place.types):
                matched += 1
        return matched / len(self.vibes)

    @staticmethod
    def _popularity(review_count):
        """1,000+ reviews counts as fully popular. We use log10 so the jump
        from 10 to 100 reviews matters more than 5,000 to 6,000."""
        if review_count <= 0:
            return 0.0
        return min(math.log10(review_count) / 3, 1.0)


class ValueScorer:

    def __init__(self, budget_remaining, days_remaining=1, travelers=1):
        self.budget_remaining = budget_remaining
        self.days_remaining = max(days_remaining, 1)
        self.travelers = max(travelers, 1)

    def daily_allowance_per_person(self):
        """How much one person can spend per day without blowing the budget."""
        return self.budget_remaining / self.days_remaining / self.travelers

    def score(self, place):
        quality = self._trusted_rating(place) / 5.0
        affordability = self._affordability(place.est_cost)
        total = 0.5 * quality + 0.5 * affordability
        return round(total * 100, 1)

    def _affordability(self, cost):
        """1.0 = free, 0.0 = costs a full day's allowance (or more)."""
        allowance = self.daily_allowance_per_person()
        if cost <= 0:
            return 1.0
        if allowance <= 0:
            return 0.0
        return max(0.0, 1.0 - cost / allowance)

    @staticmethod
    def _trusted_rating(place, min_reviews=50):
        """A 5.0 with 3 reviews is less trustworthy than a 4.6 with 3,000.
        Places with few reviews get pulled toward an 'average' 3.5."""
        if place.review_count >= min_reviews:
            return place.rating
        weight = place.review_count / min_reviews
        return weight * place.rating + (1 - weight) * 3.5


def score_and_rank(places, vibe_scorer, value_scorer, sort_by="vibe_score"):
    """Fill in both scores on every place, then sort best-first."""
    for place in places:
        place.vibe_score = vibe_scorer.score(place)
        place.value_score = value_scorer.score(place)

    # lambda is a tiny inline function, like a Java lambda: p -> p.getVibeScore()
    places.sort(key=lambda p: getattr(p, sort_by), reverse=True)
    return places
