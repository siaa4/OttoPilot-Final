"""
real_test.py - Run the agent with REAL API keys.

Put this file next to demo.py (in the folder that contains ottopilot_agent/),
set your keys in the terminal, then run:  python3 real_test.py
"""

import os

from ottopilot_agent import TripContext, TripAgent

# Stop early with a clear message if a key is missing
for key in ["ANTHROPIC_API_KEY", "GOOGLE_PLACES_API_KEY"]:
    if not os.getenv(key):
        raise SystemExit(f"Missing {key}. Set it in the terminal first (see instructions).")

# Weather only forecasts ~16 days ahead, so pick dates close to today.
trip = TripContext(
    destination="Lisbon",
    start_date="2026-12-10",
    end_date="2026-12-12",
    vibes=["foodie", "cultural"],
    budget_total=1500,
    budget_remaining=1100,
    travelers=1,
)

agent = TripAgent(trip)
plan = agent.plan_trip("Plan a 3-day foodie trip to Lisbon. I love seafood and museums.")

print("\n========== THE PLAN ==========\n")
print(plan)
print(f"\nThe agent made {len(agent.activity_log)} tool calls.")
