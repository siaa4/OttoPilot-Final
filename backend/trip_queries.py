"""OttoPilot on the team MySQL database (OTTO_DB=real, see agent/db.py).

Enzo's Methods.py does the SQL (schema: database/OttoPilot.sql). This thin layer only lines his
methods up with what the agent expects, without changing his file:
  - connection settings come from MYSQL_* env vars instead of the hard-coded placeholder password
  - over budget returns -1 (his raises OverBudgetError)
  - clear_day keeps the day's flights (his deletes them, which would drop the flight home on a re-plan)
  - remove_item returns True/False and add_step returns the step number
  - MySQL DECIMAL / DATE / DATETIME come back as plain float / "YYYY-MM-DD" / "YYYY-MM-DDTHH:MM"
  - vibe is trimmed to the column's 255 characters
"""
import os
from datetime import date, datetime
from decimal import Decimal

import Methods as m

m.DB = dict(
    host=os.environ.get("MYSQL_HOST", "localhost"),
    port=int(os.environ.get("MYSQL_PORT", 3306)),
    user=os.environ.get("MYSQL_USER", "root"),
    password=os.environ.get("MYSQL_PASSWORD", ""),
    database=os.environ.get("MYSQL_DB", "ottopilot"),
)


def _plain(v):
    if isinstance(v, Decimal):
        return float(v)
    if isinstance(v, datetime):
        return v.isoformat(timespec="minutes")
    if isinstance(v, date):
        return v.isoformat()
    return v


def _row(r):
    return {k: _plain(v) for k, v in r.items()} if r else r


def _rows(rs):
    return [_row(r) for r in rs]


# ---------- users ----------
def sign_up(full_name, email_address, password):
    return m.sign_up(full_name, email_address, password)


def login(email_address, password):
    return m.login(email_address, password)


def get_user(user_id):
    return _row(m.get_user(user_id))


# ---------- trips ----------
def create_trip(user_id, country):
    return m.create_trip(user_id, country)


def save_trip_details(trip_id, departing_from, city, start_date, end_date, budget, vibe):
    m.save_trip_details(trip_id, departing_from, city, str(start_date)[:10], str(end_date)[:10], budget, (vibe or "")[:255])


def get_trip(trip_id):
    return _row(m.get_trip(trip_id))


def get_user_trips(user_id):
    return _rows(m.get_user_trips(user_id))


def finalize_trip(trip_id, booking_url):
    m.finalize_trip(trip_id, booking_url)


def delete_trip(trip_id):
    m.delete_trip(trip_id)


# ---------- trip items ----------
def price_level_for(item_type, cost):
    return m.price_level_for(item_type, cost)


def add_flight(trip_id, day_number, flight_name, description, cost, departure_time, arrival_time):
    try:
        return m.add_flight(trip_id, day_number, flight_name, description, cost, departure_time, arrival_time or departure_time)
    except m.OverBudgetError:
        return -1


def add_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address, link):
    try:
        return m.add_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address, link)
    except m.OverBudgetError:
        return -1


def remove_item(trip_id, item_id):
    found = any(i["item_id"] == item_id for i in m.get_trip_items(trip_id))
    m.remove_item(trip_id, item_id)
    return found


def clear_day(trip_id, day_number):
    for i in m.get_trip_items(trip_id):
        if i["day_number"] == day_number and i["item_type"] != "flight":
            m.remove_item(trip_id, i["item_id"])


def get_trip_items(trip_id):
    return _rows(m.get_trip_items(trip_id))


def get_total_spent(trip_id):
    return float(m.get_total_spent(trip_id))


def get_spent_by_type(trip_id):
    return {k: float(v) for k, v in m.get_spent_by_type(trip_id).items()}


# ---------- Otto's thinking steps ----------
def add_step(trip_id, label, detail):
    m.add_step(trip_id, label[:255], (detail or "")[:500])
    steps = m.get_steps(trip_id, 0)
    return steps[-1]["step_number"] if steps else 1


def get_steps(trip_id, after_step_number=0):
    return _rows(m.get_steps(trip_id, after_step_number))


# ---------- chat ----------
def add_message(user_id, trip_id, sender, content):
    m.add_message(user_id, trip_id, sender, content)


def get_messages(user_id):
    return _rows(m.get_messages(user_id))
