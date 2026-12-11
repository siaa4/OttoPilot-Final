"""OttoPilot database layer: MySQL (slides 10-12).

Same 21 methods as the slide. Used when OTTO_DB=real (see agent/db.py).
Connection comes from MYSQL_HOST / MYSQL_PORT / MYSQL_USER / MYSQL_PASSWORD / MYSQL_DB.
Create the tables first: mysql -u root < schema.sql
"""
import hashlib
import os
from contextlib import contextmanager
from datetime import date
from decimal import Decimal

import pymysql
import pymysql.cursors


class _C:
    """Tiny wrapper so each query reads like c.execute(sql, args).fetchone()."""
    def __init__(self, conn):
        self.conn = conn

    def execute(self, sql, args=()):
        cur = self.conn.cursor()
        cur.execute(sql, args)
        return _Cur(cur)


class _Cur:
    def __init__(self, cur):
        self.cur, self.lastrowid, self.rowcount = cur, cur.lastrowid, cur.rowcount

    def fetchone(self):
        return _clean(self.cur.fetchone())

    def __iter__(self):
        return (_clean(r) for r in self.cur.fetchall())


def _clean(r):
    # DECIMAL -> float and DATE -> "YYYY-MM-DD", so the API returns the same shapes as before
    if r is None:
        return None
    return {k: float(v) if isinstance(v, Decimal) else v.isoformat() if isinstance(v, date) else v
            for k, v in r.items()}


@contextmanager
def _conn():
    conn = pymysql.connect(
        host=os.environ.get("MYSQL_HOST", "127.0.0.1"),
        port=int(os.environ.get("MYSQL_PORT", 3306)),
        user=os.environ.get("MYSQL_USER", "root"),
        password=os.environ.get("MYSQL_PASSWORD", ""),
        database=os.environ.get("MYSQL_DB", "ottopilot"),
        cursorclass=pymysql.cursors.DictCursor,
    )
    try:
        yield _C(conn)
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _hash(pw):
    return hashlib.sha256(pw.encode()).hexdigest()


# ---------- users ----------
def sign_up(full_name, email_address, password):
    with _conn() as c:
        try:
            return c.execute("INSERT INTO users (full_name,email_address,password) VALUES (%s,%s,%s)",
                             (full_name, email_address, _hash(password))).lastrowid
        except pymysql.err.IntegrityError:
            return -1


def login(email_address, password):
    with _conn() as c:
        r = c.execute("SELECT user_id FROM users WHERE email_address=%s AND password=%s",
                      (email_address, _hash(password))).fetchone()
        return r["user_id"] if r else -1


def get_user(user_id):
    with _conn() as c:
        r = c.execute("SELECT user_id, full_name, email_address FROM users WHERE user_id=%s", (user_id,)).fetchone()
        return dict(r) if r else None


# ---------- trips ----------
def create_trip(user_id, country):
    with _conn() as c:
        return c.execute("INSERT INTO trips (user_id, country) VALUES (%s,%s)", (user_id, country)).lastrowid


def save_trip_details(trip_id, departing_from, city, start_date, end_date, budget, vibe):
    days = (date.fromisoformat(str(end_date)) - date.fromisoformat(str(start_date))).days + 1
    with _conn() as c:
        c.execute("""UPDATE trips SET departing_from=%s, city=%s, start_date=%s, end_date=%s, num_days=%s,
                     budget=%s, vibe=%s WHERE trip_id=%s""",
                  (departing_from, city, str(start_date), str(end_date), days, budget, vibe, trip_id))


def get_trip(trip_id):
    with _conn() as c:
        r = c.execute("""SELECT t.*, u.full_name, u.email_address FROM trips t
                         JOIN users u ON u.user_id=t.user_id WHERE trip_id=%s""", (trip_id,)).fetchone()
        return dict(r) if r else None


def get_user_trips(user_id):
    with _conn() as c:
        return [dict(r) for r in c.execute("SELECT * FROM trips WHERE user_id=%s ORDER BY trip_id DESC", (user_id,))]


def finalize_trip(trip_id, booking_url):
    with _conn() as c:
        c.execute("UPDATE trips SET status='planned', booking_url=%s WHERE trip_id=%s", (booking_url, trip_id))


def delete_trip(trip_id):
    with _conn() as c:
        c.execute("DELETE FROM trips WHERE trip_id=%s", (trip_id,))


# ---------- trip items ----------
def _remaining(c, trip_id):
    b = c.execute("SELECT budget FROM trips WHERE trip_id=%s", (trip_id,)).fetchone()["budget"]
    s = c.execute("SELECT COALESCE(SUM(cost),0) s FROM trip_items WHERE trip_id=%s", (trip_id,)).fetchone()["s"]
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
                            cost,departure_time,arrival_time) VALUES (%s,%s,'flight',%s,%s,%s,%s,%s)""",
                         (trip_id, day_number, flight_name, description, cost, departure_time, arrival_time)).lastrowid


def add_item(trip_id, day_number, item_type, item_name, description, time_of_day, cost, address, link):
    with _conn() as c:
        if cost > _remaining(c, trip_id):
            return -1
        return c.execute("""INSERT INTO trip_items (trip_id,day_number,item_type,item_name,description,
                            time_of_day,cost,price_level,address,link) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)""",
                         (trip_id, day_number, item_type, item_name, description, time_of_day, cost,
                          price_level_for(item_type, cost), address, link)).lastrowid


def remove_item(trip_id, item_id):
    with _conn() as c:
        return c.execute("DELETE FROM trip_items WHERE trip_id=%s AND item_id=%s", (trip_id, item_id)).rowcount > 0


def clear_day(trip_id, day_number):
    with _conn() as c:
        c.execute("DELETE FROM trip_items WHERE trip_id=%s AND day_number=%s AND item_type!='flight'",
                  (trip_id, day_number))


def get_trip_items(trip_id):
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM trip_items WHERE trip_id=%s ORDER BY day_number, item_id", (trip_id,))]


def get_total_spent(trip_id):
    with _conn() as c:
        return float(c.execute("SELECT COALESCE(SUM(cost),0) s FROM trip_items WHERE trip_id=%s",
                               (trip_id,)).fetchone()["s"])


def get_spent_by_type(trip_id):
    with _conn() as c:
        return {r["item_type"]: float(r["s"]) for r in c.execute(
            "SELECT item_type, SUM(cost) s FROM trip_items WHERE trip_id=%s GROUP BY item_type", (trip_id,))}


# ---------- otter thinking steps ----------
def add_step(trip_id, label, detail):
    with _conn() as c:
        n = c.execute("SELECT COALESCE(MAX(step_number),0)+1 n FROM agent_steps WHERE trip_id=%s",
                      (trip_id,)).fetchone()["n"]
        c.execute("INSERT INTO agent_steps (trip_id,step_number,label,detail) VALUES (%s,%s,%s,%s)",
                  (trip_id, n, label, detail[:500]))
        return n


def get_steps(trip_id, after_step_number=0):
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM agent_steps WHERE trip_id=%s AND step_number>%s ORDER BY step_number",
            (trip_id, after_step_number))]


# ---------- chat ----------
def add_message(user_id, trip_id, sender, content):
    with _conn() as c:
        return c.execute("INSERT INTO messages (user_id,trip_id,sender,content) VALUES (%s,%s,%s,%s)",
                         (user_id, trip_id, sender, content)).lastrowid


def get_messages(user_id):
    with _conn() as c:
        return [dict(r) for r in c.execute(
            "SELECT * FROM messages WHERE user_id=%s ORDER BY message_id", (user_id,))]
