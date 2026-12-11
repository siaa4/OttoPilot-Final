"""Pick the database module.

OTTO_DB=real  -> backend/trip_queries.py: Enzo's Methods.py on MySQL (schema: database/OttoPilot.sql)
anything else -> devdb/trip_queries.py (local SQLite stand-in, same methods)
"""
import os

if os.environ.get("OTTO_DB") == "real":
    import trip_queries as q  # noqa: F401  Enzo's module
else:
    from devdb import trip_queries as q  # noqa: F401
