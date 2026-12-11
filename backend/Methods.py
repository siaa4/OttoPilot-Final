from datetime import date, datetime
from decimal import Decimal
import mysql.connector

DB = dict(host="localhost", user="root", password="your_password_here", database="ottopilot")


class OverBudgetError(Exception):
    pass


def _query(sql, params=()):
    connection = mysql.connector.connect(**DB)
    try:
        cursor = connection.cursor(dictionary=True)
        cursor.execute(sql, params)
        return cursor.fetchall()
    finally:
        connection.close()


def _first(sql, params=()):
    rows = _query(sql, params)
    return rows[0] if rows else None


def _execute(sql, params=()):
    connection = mysql.connector.connect(**DB)
    try:
        cursor = connection.cursor()
        cursor.execute(sql, params)
        connection.commit()
        return cursor.lastrowid
    finally:
        connection.close()


def sign_up(full_name, email_address, password):
    if not password or not password.strip():
        raise ValueError("Password cannot be empty")
    email_address = email_address.strip().lower()
    if _first("SELECT user_id FROM users WHERE email_address = %s", (email_address,)):
        return -1
    try:
        return _execute("INSERT INTO users (full_name, email_address, password) VALUES (%s, %s, %s)",
                        (full_name.strip(), email_address, password))
    except mysql.connector.IntegrityError:
        return -1


def login(email_address, password):
    row = _first("SELECT user_id FROM users WHERE email_address = %s AND password = %s",
                 (email_address.strip().lower(), password))
    return row["user_id"] if row else -1


def get_user(user_id):
    return _first("SELECT user_id, full_name, email_address FROM users WHERE user_id = %s", (user_id,))


def create_trip(user_id, country):
    return _execute("INSERT INTO trips (user_id, country) VALUES (%s, %s)", (user_id, country))


def save_trip_details(trip_id, departing_from, city, start_date, end_date, budget, vibe):
    start, end = date.fromisoformat(start_date), date.fromisoformat(end_date)
    if end < start:
        raise ValueError("End date cannot be before the start date")
    _execute("UPDATE trips SET departing_from = %s, city = %s, start_date = %s, end_date = %s, "
             "num_days = %s, budget = %s, vibe = %s WHERE trip_id = %s",
             (departing_from, city, start, end, (end - start).days + 1, Decimal(str(budget)), vibe, trip_id))


def get_trip(trip_id):
    return _first("SELECT trips.*, users.full_name, users.email_address "
                  "FROM trips JOIN users ON trips.user_id = users.user_id WHERE trips.trip_id = %s", (trip_id,))


def get_user_trips(user_id):
    return _query("SELECT * FROM trips WHERE user_id = %s ORDER BY trip_id DESC", (user_id,))


def finalize_trip(trip_id, booking_url):
    _execute("UPDATE trips SET status = 'planned', booking_url = %s WHERE trip_id = %s", (booking_url, trip_id))


def delete_trip(trip_id):
    _execute("DELETE FROM trips WHERE trip_id = %s", (trip_id,))


def price_level_for(item_type, cost):
    if item_type == "flight" or cost <= 0:
        return None
    cutoffs = {"hotel": (100, 200, 350), "restaurant": (15, 35, 70)}.get(item_type, (20, 50, 100))
    return 1 + sum(cost >= cutoff for cutoff in cutoffs)


def _insert_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost,
                 address, link, departure_time, arrival_time):
    cost = Decimal(str(cost))
    if cost < 0:
        raise ValueError("Cost cannot be negative")
    row = _first("SELECT budget, (SELECT COALESCE(SUM(cost), 0) FROM trip_items WHERE trip_id = %s) AS spent "
                 "FROM trips WHERE trip_id = %s", (trip_id, trip_id))
    if row is None:
        raise ValueError(f"Trip {trip_id} does not exist")
    if row["spent"] + cost > row["budget"]:
        raise OverBudgetError(f"${cost} would bring the total to ${row['spent'] + cost} of the ${row['budget']} budget")
    return _execute("INSERT INTO trip_items (trip_id, day_number, item_type, item_name, description, time_of_day, "
                    "cost, price_level, address, link, departure_time, arrival_time) "
                    "VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
                    (trip_id, day_number, item_type, item_name, description, time_of_day, cost,
                     price_level_for(item_type, cost), address, link, departure_time, arrival_time))


def add_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address, link):
    return _insert_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address, link, None, None)


def add_flight(trip_id, day_number, flight_name, description, cost, departure_time, arrival_time):
    departs = datetime.fromisoformat(departure_time.strip().replace(" ", "T"))
    arrives = datetime.fromisoformat(arrival_time.strip().replace(" ", "T"))
    return _insert_item(trip_id, day_number, "flight", flight_name, description, None, cost, None, None, departs, arrives)


def remove_item(trip_id, item_id):
    _execute("DELETE FROM trip_items WHERE item_id = %s AND trip_id = %s", (item_id, trip_id))


def clear_day(trip_id, day_number):
    _execute("DELETE FROM trip_items WHERE trip_id = %s AND day_number = %s", (trip_id, day_number))


def get_trip_items(trip_id):
    return _query("SELECT * FROM trip_items WHERE trip_id = %s ORDER BY day_number ASC, item_id ASC", (trip_id,))


def get_total_spent(trip_id):
    return _first("SELECT COALESCE(SUM(cost), 0) AS total FROM trip_items WHERE trip_id = %s", (trip_id,))["total"]


def get_spent_by_type(trip_id):
    rows = _query("SELECT item_type, SUM(cost) AS total FROM trip_items WHERE trip_id = %s GROUP BY item_type", (trip_id,))
    return {row["item_type"]: row["total"] for row in rows}


def add_step(trip_id, label, detail):
    _execute("INSERT INTO agent_steps (trip_id, step_number, label, detail) "
             "SELECT %s, COALESCE(MAX(step_number), 0) + 1, %s, %s FROM agent_steps WHERE trip_id = %s",
             (trip_id, label, detail, trip_id))


def get_steps(trip_id, after_step_number):
    return _query("SELECT * FROM agent_steps WHERE trip_id = %s AND step_number > %s ORDER BY step_number ASC",
                  (trip_id, after_step_number))


def add_message(user_id, trip_id, sender, content):
    _execute("INSERT INTO messages (user_id, trip_id, sender, content) VALUES (%s, %s, %s, %s)",
             (user_id, trip_id, sender, content))


def get_messages(user_id):
    return _query("SELECT * FROM messages WHERE user_id = %s ORDER BY message_id ASC", (user_id,))