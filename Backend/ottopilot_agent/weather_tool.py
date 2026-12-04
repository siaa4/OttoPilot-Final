"""
weather_tool.py - Daily forecast for the trip, using Open-Meteo.

Open-Meteo is free and needs NO API key. Two steps:
  1. Geocoding: turn "Lisbon" into latitude/longitude.
  2. Forecast: get the daily weather for those coordinates.

Note: Open-Meteo only forecasts about 16 days ahead. For trips further out,
we return a friendly message instead of crashing.
"""

from datetime import date, timedelta

import requests

from .base_tool import BaseTool
from .models import WeatherDay

GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"
MAX_FORECAST_DAYS = 16

# Open-Meteo sends a number code; we turn it into words.
WEATHER_CODES = {
    0: "Clear", 1: "Mostly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow",
    80: "Rain showers", 81: "Rain showers", 82: "Violent rain showers",
    95: "Thunderstorm", 96: "Thunderstorm with hail", 99: "Thunderstorm with hail",
}


class WeatherTool(BaseTool):

    name = "get_weather"
    description = (
        "Get the daily weather forecast for the trip destination. Use it "
        "BEFORE planning each day: put outdoor activities on days where "
        "outdoor_friendly is true and indoor activities on rainy days."
    )
    input_schema = {
        "type": "object",
        "properties": {
            "start_date": {"type": "string", "description": "YYYY-MM-DD"},
            "end_date": {"type": "string", "description": "YYYY-MM-DD"},
        },
        "required": ["start_date", "end_date"],
    }

    def __init__(self, trip, mock_mode=False):
        self.trip = trip
        self.mock_mode = mock_mode

    def run(self, start_date, end_date):
        if self.mock_mode:
            return self._fake_forecast(start_date, end_date)

        # Check if the dates are close enough to forecast
        last_forecast_day = date.today() + timedelta(days=MAX_FORECAST_DAYS - 1)
        if date.fromisoformat(start_date) > last_forecast_day:
            return {
                "available": False,
                "message": "Trip is too far away for a forecast. Plan a mix of "
                           "indoor and outdoor activities each day.",
            }
        # If only part of the trip can be forecast, cut the end date down
        end_date = min(date.fromisoformat(end_date), last_forecast_day).isoformat()

        lat, lng = self._geocode(self.trip.destination)

        response = requests.get(FORECAST_URL, params={
            "latitude": lat,
            "longitude": lng,
            "daily": "weather_code,temperature_2m_max,temperature_2m_min,"
                     "precipitation_probability_max",
            "timezone": "auto",
            "start_date": start_date,
            "end_date": end_date,
        }, timeout=10)
        response.raise_for_status()
        daily = response.json()["daily"]

        # The API gives us parallel lists: dates[0] goes with highs[0], etc.
        # zip() walks through all the lists together, one day at a time.
        days = []
        for day, code, high, low, rain in zip(
            daily["time"],
            daily["weather_code"],
            daily["temperature_2m_max"],
            daily["temperature_2m_min"],
            daily["precipitation_probability_max"],
        ):
            days.append(self._make_day(day, code, high, low, rain or 0))

        return {"available": True, "days": [d.to_dict() for d in days]}

    def _geocode(self, city):
        response = requests.get(GEOCODE_URL, params={"name": city, "count": 1}, timeout=10)
        response.raise_for_status()
        results = response.json().get("results")
        if not results:
            raise ValueError(f"Could not find a location called '{city}'")
        return results[0]["latitude"], results[0]["longitude"]

    @staticmethod
    def _make_day(day, code, high, low, rain_chance):
        # Our simple rule for "good day to be outside"
        outdoor_friendly = rain_chance < 40 and code < 61 and 5 <= high <= 35
        return WeatherDay(
            date=day,
            high_c=high,
            low_c=low,
            rain_chance=rain_chance,
            summary=WEATHER_CODES.get(code, "Unknown"),
            outdoor_friendly=outdoor_friendly,
        )

    def _fake_forecast(self, start_date, end_date):
        """Fake weather for testing: every third day rains."""
        start = date.fromisoformat(start_date)
        end = date.fromisoformat(end_date)
        days = []
        i = 0
        while start + timedelta(days=i) <= end:
            day = (start + timedelta(days=i)).isoformat()
            if i % 3 == 2:
                days.append(self._make_day(day, 63, 15, 10, 80))
            else:
                days.append(self._make_day(day, 1, 19, 11, 10))
            i += 1
        return {"available": True, "days": [d.to_dict() for d in days]}
