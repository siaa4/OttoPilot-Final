"""Daily weather for the trip from Open-Meteo (free, no key).

Within 16 days: the real forecast. Further out: last year's weather on the same dates, labelled
'typical', which is still good enough to put museums on likely-rainy days."""
from datetime import date, timedelta

import requests

_cache: dict = {}
CODES = {0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "cloudy", 45: "fog", 48: "fog",
         51: "drizzle", 53: "drizzle", 55: "drizzle", 61: "rain", 63: "rain", 65: "heavy rain",
         71: "snow", 73: "snow", 75: "heavy snow", 80: "showers", 81: "showers", 82: "heavy showers",
         95: "thunderstorm", 96: "thunderstorm", 99: "thunderstorm"}


def daily(lat, lng, start, end):
    """[{date, summary, high_c, low_c, rain_mm, wet, source}] or [] if unavailable."""
    key = (round(lat, 2), round(lng, 2), str(start), str(end))
    if key in _cache:
        return _cache[key]
    s, e = date.fromisoformat(str(start)), date.fromisoformat(str(end))
    forecast = (s - date.today()).days <= 15
    if not forecast:  # same dates last year (archive needs a date in the past)
        years = max(1, s.year - date.today().year + 1)
        s, e = s.replace(year=s.year - years), e.replace(year=e.year - years)
    url = "https://api.open-meteo.com/v1/forecast" if forecast else "https://archive-api.open-meteo.com/v1/archive"
    try:
        r = requests.get(url, timeout=8, params={
            "latitude": lat, "longitude": lng, "start_date": s.isoformat(), "end_date": e.isoformat(),
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum", "timezone": "auto"})
        d = r.json()["daily"]
    except (requests.RequestException, ValueError, KeyError):
        return []
    out = []
    for i, day in enumerate(d["time"]):
        rain = d["precipitation_sum"][i] or 0
        code = d["weather_code"][i]
        out.append({
            "date": (date.fromisoformat(str(start)) + timedelta(days=i)).isoformat(),
            "summary": CODES.get(code, "mixed"), "high_c": d["temperature_2m_max"][i],
            "low_c": d["temperature_2m_min"][i], "rain_mm": round(rain, 1),
            "wet": rain >= 2 or (code or 0) >= 51, "source": "forecast" if forecast else "typical",
        })
    _cache[key] = out
    return out
