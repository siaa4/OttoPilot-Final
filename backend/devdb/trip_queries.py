"""Local stand-in for Enzo's trip_queries.py.

Same method names and arguments as the real MySQL module, backed by SQLite so the
agent can run and be tested without the team database. In the real app, set
OTTO_DB=real and the agent imports Enzo's module instead (see agent/db.py).
"""
import hashlib
import os
import sqlite3
from datetime import date

DB_PATH = os.environ.get("OTTO_DEV_DB", os.path.join(os.path.dirname(__file__), "dev.sqlite"))

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY AUTOINCREMENT, full_name TEXT,
  email_address TEXT UNIQUE, password TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS trips (
  trip_id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(user_id) ON DELETE CASCADE,
  country TEXT, city TEXT, departing_from TEXT, start_date TEXT, end_date TEXT,
  num_days INTEGER, budget REAL NOT NULL DEFAULT 0, vibe TEXT,
  status TEXT DEFAULT 'draft', booking_url TEXT);
CREATE TABLE IF NOT EXISTS trip_items (
  item_id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id INTEGER REFERENCES trips(trip_id) ON DELETE CASCADE,
  day_number INTEGER, item_type TEXT, item_name TEXT, description TEXT,
  time_of_day TEXT, cost REAL NOT NULL DEFAULT 0, price_level INTEGER,
  address TEXT, link TEXT, departure_time TEXT, arrival_time TEXT);
CREATE TABLE IF NOT EXISTS agent_steps (
  step_id INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id INTEGER REFERENCES trips(trip_id) ON DELETE CASCADE,
  step_number INTEGER, label TEXT, detail TEXT);
CREATE TABLE IF NOT EXISTS messages (
  message_id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(user_id) ON DELETE CASCADE,
  trip_id INTEGER REFERENCES trips(trip_id) ON DELETE CASCADE,
  sender TEXT, content TEXT);
"""


def _conn():
    c = sqlite3.connect(DB_PATH)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys = ON")
    c.executescript(SCHEMA)
    return c


def _hash(pw):
    return hashlib.sha256(pw.encode()).hexdigest()


# ---------- users ----------
def sign_up(full_name, email_address, password):
    with _conn() as c:
        try:
            return c.execute("INSERT INTO users (full_name,email_address,password) VALUES (?,?,?)",
                             (full_name, email_address, _hash(password))).lastrowid
        except sqlite3.IntegrityError:
            return -1


def login(email_address, password):
    with _conn() as c:
        r = c.execute("SELECT user_id FROM users WHERE email_address=? AND password=?",
                      (email_address, _hash(password))).fetchone()
        return r["user_id"] if r else -1


def get_user(user_id):
    with _conn() as c:
        r = c.execute("SELECT user_id, full_name, email_address FROM users WHERE user_id=?", (user_id,)).fetchone()
        return dict(r) if r else None


# ---------- trips ----------
def create_trip(user_id, country):
    with _conn() as c:
        return c.execute("INSERT INTO trips (user_id, country) VALUES (?,?)", (user_id, country)).lastrowid


def save_trip_details(trip_id, departing_from, city, start_date, end_date, budget, vibe):
    days = (date.fromisoformat(str(end_date)) - date.fromisoformat(str(start_date))).days + 1
    with _conn() as c:
        c.execute("""UPDATE trips SET departing_from=?, city=?, start_date=?, end_date=?, num_days=?,
                     budget=?, vibe=? WHERE trip_id=?""",
                  (departing_from, city, str(start_date), str(end_date), days, budget, vibe, trip_id))


def get_trip(trip_id):
    with _conn() as c:
        r = c.execute("""SELECT t.*, u.full_name, u.email_address FROM trips t
                         JOIN users u ON u.user_id=t.user_id WHERE trip_id=?""", (trip_id,)).fetchone()
        return dict(r) if r else None


def get_user_trips(user_id):
    with _conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM trips WHERE user_id=? ORDER BY trip_id DESC", (user_id,))]


def finalize_trip(trip_id, booking_url):
    with _conn() as c:
        c.execute("UPDATE trips SET status='planned', booking_url=? WHERE trip_id=?", (booking_url, trip_id))


def delete_trip(trip_id):
    with _conn() as c:
        c.execute("DELETE FROM trips WHERE trip_id=?", (trip_id,))


# ---------- trip items ----------
def _remaining(c, trip_id):
    b = c.execute("SELECT budget FROM trips WHERE trip_id=?", (trip_id,)).fetchone()["budget"]
    s = c.execute("SELECT COALESCE(SUM(cost),0) s FROM trip_items WHERE trip_id=?", (trip_id,)).fetchone()["s"]
    return float(b) - float(s)


def price_level_for(item_type, cost):
    if item_type == "flight" or not cost:
        return None
    bands = {"hotel": (80, 160, 300), "restaurant": (15, 35, 70), "activity": (20, 50, 120)}
    a, b, d = bands.get(item_type, (20, 50, 120))
    return 1 if cost <= a else 2 if cost <= b else 3 if cost <= d else 4


def add_flight(trip_id, day_number, flight_name, description, cost, departure_time, arrival_time):
    with _conn() as c:
        if cost > _remaining(c, trip_id):
            return -1
        return c.execute("""INSERT INTO trip_items (trip_id,day_number,item_type,item_name,description,
                            cost,departure_time,arrival_time) VALUES (?,?,'flight',?,?,?,?,?)""",
                         (trip_id, day_number, flight_name, description, cost, departure_time, arrival_time)).lastrowid


def add_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address, link):
    with _conn() as c:
        if cost > _remaining(c, trip_id):
            return -1
        return c.execute("""INSERT INTO trip_items (trip_id,day_number,item_type,item_name,description,
                            time_of_day,cost,price_level,address,link) VALUES (?,?,?,?,?,?,?,?,?,?)""",
                         (trip_id, day_number, item_type, item_name, description, time_of_day, cost,
                          price_level_for(item_type, cost), address, link)).lastrowid


def remove_item(trip_id, item_id):
    with _conn() as c:
        return c.execute("DELETE FROM trip_items WHERE trip_id=? AND item_id=?", (trip_id, item_id)).rowcount > 0


def clear_day(trip_id, day_number):
    with _conn() as c:
        c.execute("DELETE FROM trip_items WHERE trip_id=? AND day_number=? AND item_type!='flight'",
                  (trip_id, day_number))


def get_trip_items(trip_id):
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM trip_items WHERE trip_id=? ORDER BY day_number, item_id", (trip_id,))]


def get_total_spent(trip_id):
    with _conn() as c:
        return float(c.execute("SELECT COALESCE(SUM(cost),0) s FROM trip_items WHERE trip_id=?",
                               (trip_id,)).fetchone()["s"])


def get_spent_by_type(trip_id):
    with _conn() as c:
        return {r["item_type"]: float(r["s"]) for r in c.execute(
            "SELECT item_type, SUM(cost) s FROM trip_items WHERE trip_id=? GROUP BY item_type", (trip_id,))}


# ---------- otter thinking steps ----------
def add_step(trip_id, label, detail):
    with _conn() as c:
        n = c.execute("SELECT COALESCE(MAX(step_number),0)+1 n FROM agent_steps WHERE trip_id=?",
                      (trip_id,)).fetchone()["n"]
        c.execute("INSERT INTO agent_steps (trip_id,step_number,label,detail) VALUES (?,?,?,?)",
                  (trip_id, n, label, detail[:500]))
        return n


def get_steps(trip_id, after_step_number=0):
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM agent_steps WHERE trip_id=? AND step_number>? ORDER BY step_number",
            (trip_id, after_step_number))]


# ---------- chat ----------
def add_message(user_id, trip_id, sender, content):
    with _conn() as c:
        return c.execute("INSERT INTO messages (user_id,trip_id,sender,content) VALUES (?,?,?,?)",
                         (user_id, trip_id, sender, content)).lastrowid


def get_messages(user_id):
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM messages WHERE user_id=? ORDER BY message_id", (user_id,))]
