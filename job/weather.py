"""Daily weather and reference evapotranspiration (ET0) from Open-Meteo.

Open-Meteo needs no API key. Its limit for non-commercial use is 10,000 calls
a day; this job makes one call per zone per day.
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta, timezone

OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"
DAILY_FIELDS = (
    "et0_fao_evapotranspiration,temperature_2m_max,temperature_2m_min,precipitation_sum"
)
UAE_TIME = timezone(timedelta(hours=4))


def uae_today() -> date:
    return datetime.now(UAE_TIME).date()


def fetch_daily_weather(
    latitude: float, longitude: float, past_days: int = 7, forecast_days: int = 7
) -> list[dict]:
    """One row per day: day, et0_mm, temp_max_c, temp_min_c, precipitation_mm, is_forecast."""
    query = urllib.parse.urlencode(
        {
            "latitude": latitude,
            "longitude": longitude,
            "daily": DAILY_FIELDS,
            "timezone": "Asia/Dubai",
            "past_days": past_days,
            "forecast_days": forecast_days,
        }
    )
    with urllib.request.urlopen(f"{OPEN_METEO_URL}?{query}", timeout=60) as response:
        daily = json.load(response)["daily"]

    today = uae_today()
    rows = []
    for i, day in enumerate(daily["time"]):
        et0 = daily["et0_fao_evapotranspiration"][i]
        if et0 is None:
            continue
        rows.append(
            {
                "day": day,
                "et0_mm": et0,
                "temp_max_c": daily["temperature_2m_max"][i],
                "temp_min_c": daily["temperature_2m_min"][i],
                "precipitation_mm": daily["precipitation_sum"][i],
                "is_forecast": date.fromisoformat(day) > today,
            }
        )
    return rows
