"""Load a finished Lisbon demo trip for the presentation (slide 9: $900 budget, $725 spent, $175 left).

Run:  python seed_demo.py      (safe to re-run: it wipes and rebuilds the demo account's trips)
Log in on the site with  demo@ottopilot.app / demo1234
"""
from agent.db import q

EMAIL, PW = "demo@ottopilot.app", "demo1234"

uid = q.sign_up("Demo Traveler", EMAIL, PW)
if uid == -1:
    uid = q.login(EMAIL, PW)
for t in q.get_user_trips(uid):
    q.delete_trip(t["trip_id"])

tid = q.create_trip(uid, "Portugal")
q.save_trip_details(tid, "New York (JFK)", "Lisbon", "2027-03-12", "2027-03-14", 900, "Into: Food & drink, History, Hidden gems | Activities they like: Walking tours, Live music, Day trips | Food they like: Local classics, Seafood, Desserts | Notes: No early mornings on day 1")

q.add_flight(tid, 1, "New York (JFK) → Lisbon (outbound)", "TAP Air Portugal TP210, direct, round-trip price",
             420, "2027-03-11T22:15", "2027-03-12T10:05")
q.add_flight(tid, 3, "Lisbon → New York (JFK) (return)", "TAP Air Portugal TP209, direct, included in round trip",
             0, "2027-03-14T15:30", "2027-03-14T18:20")

D = [  # day, type, name, description, slot, cost, address
    (1, "hotel", "Lisboa Pessoa Hotel (2 nights)", "Boutique hotel in Chiado", "night", 150, "R. do Alecrim 30, Lisbon"),
    (1, "restaurant", "Time Out Market", "Lunch after landing, lots of local stalls", "afternoon", 18, "Av. 24 de Julho 49, Lisbon"),
    (1, "activity", "Tram 28 through Alfama", "Classic tram ride past the old town", "afternoon", 3, "Praça Martim Moniz, Lisbon"),
    (1, "activity", "Fado night in Alfama", "Live fado show", "evening", 30, "R. de São Miguel 23, Lisbon"),
    (2, "activity", "Sintra day trip", "Pena Palace and the Moorish Castle", "morning", 40, "Sintra, Portugal"),
    (2, "restaurant", "Cervejaria Ramiro", "Seafood dinner", "evening", 49, "Av. Almirante Reis 1, Lisbon"),
    (3, "restaurant", "Pastéis de Belém", "Custard tarts for breakfast", "morning", 5, "R. de Belém 84, Lisbon"),
    (3, "activity", "Belém Tower", "16th-century fortress on the river", "morning", 10, "Av. Brasília, Lisbon"),
]
for day, kind, name, desc, slot, cost, addr in D:
    q.add_item(tid, day, kind, name, desc, slot, cost, addr, "")

for label, detail in [
    ("Read your trip", "3 days in Lisbon, $900 budget. Likes walking tours, live music, day trips, seafood and local classics"),
    ("Searched flights", "Picked TAP TP210 nonstop, $420 round trip"),
    ("Found a stay", "Lisboa Pessoa Hotel in Chiado, $150 for 2 nights"),
    ("Planned day 1", "Light day after the overnight flight: market, tram, fado"),
    ("Planned day 2", "Sintra in the morning while you're fresh, seafood dinner"),
    ("Planned day 3", "Belém before the flight home"),
    ("Checked budget", "$725 spent, $175 left"),
]:
    q.add_step(tid, label, detail)

q.add_message(uid, tid, "user", "Plan me 3 days in Lisbon under $900, I love food and history.")
q.add_message(uid, tid, "otter", "Done! Your trip comes to $725, so you have $175 left. Day 2 is Sintra; want me to swap anything?")

print(f"Demo ready: trip {tid}, spent ${q.get_total_spent(tid):.0f} of $900. Log in as {EMAIL} / {PW}")
