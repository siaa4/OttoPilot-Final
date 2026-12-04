"""
demo.py - Try the tools WITHOUT any API keys (mock mode).

Run it from the folder that contains ottopilot_agent/:
    python demo.py
"""

from ottopilot_agent import TripContext, ActivityTool, FoodTool, WeatherTool

trip = TripContext(
    destination="Lisbon",
    start_date="2026-12-01",
    end_date="2026-12-05",
    vibes=["foodie", "cultural"],
    budget_total=1500,
    budget_remaining=1100,   # e.g. $400 already spent on the flight
    travelers=1,
)

print("=== WEATHER ===")
weather = WeatherTool(trip, mock_mode=True).run("2026-12-01", "2026-12-05")
for day in weather["days"]:
    print(f"{day['date']}: {day['summary']:<12} outdoor? {day['outdoor_friendly']}")

print("\n=== ACTIVITIES (sorted by vibe) ===")
activities = ActivityTool(trip).run(query="things to do")
for p in activities["results"]:
    print(f"{p['name']:<24} ${p['est_cost']:>4}  vibe {p['vibe_score']:>5}  value {p['value_score']:>5}")

print("\n=== DINNER (sorted by value) ===")
food = FoodTool(trip).run(meal="dinner", cuisine="seafood")
for p in food["results"]:
    print(f"{p['name']:<24} ${p['est_cost']:>4}  vibe {p['vibe_score']:>5}  value {p['value_score']:>5}")
