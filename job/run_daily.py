"""Daily job: weather, satellite readings, water needs and alerts for every confirmed plot.

GitHub Actions runs it every morning (.github/workflows/daily-job.yml). It logs
in as the job's own account, which may only write water data:

    SUPABASE_URL                     https://<project>.supabase.co
    SUPABASE_PUBLISHABLE_KEY         the project's publishable key
    JOB_EMAIL, JOB_PASSWORD          the job account (team_members role 'job')

Without them it runs a demo on two sample plots and prints the results.

    python job/run_daily.py          # saves to Supabase, or demo if not set up
    python job/run_daily.py --demo   # always the demo
"""

from __future__ import annotations

import os
import sys
from datetime import timedelta

from alerts import detect
from satellite import find_scenes, is_cloudy, plot_indices
from supabase_rest import SupabaseRest, sign_in
from water_need import litres_per_palm_per_day
from weather import fetch_daily_weather, uae_today

LOOKBACK_DAYS = 10

# Two plots of one Liwa farm, from our 5 Dec 2026 data test.
DEMO_CENTRE = {"latitude": 23.1657, "longitude": 53.718}
DEMO_PLOTS = {
    "Sample plot A": [
        [53.7172, 23.1640], [53.7190, 23.1640], [53.7190, 23.1656],
        [53.7172, 23.1656], [53.7172, 23.1640],
    ],
    "Sample plot B": [
        [53.7170, 23.1659], [53.7187, 23.1659], [53.7187, 23.1674],
        [53.7170, 23.1674], [53.7170, 23.1659],
    ],
}


def as_feature(geometry: dict) -> dict:
    return {"type": "Feature", "properties": {}, "geometry": geometry}


def run_demo() -> None:
    today = uae_today()
    weather = fetch_daily_weather(DEMO_CENTRE["latitude"], DEMO_CENTRE["longitude"])
    forecast = [row["et0_mm"] for row in weather if row["is_forecast"]][:7]
    et0 = sum(forecast) / len(forecast) if forecast else None
    print(f"Mean ET0 over the next 7 days: {et0:.2f} mm/day" if et0 else "No forecast")

    start = today - timedelta(days=30)
    for name, ring in DEMO_PLOTS.items():
        geometry = {"type": "Polygon", "coordinates": [ring]}
        scenes = find_scenes(geometry, start, today)
        print(f"\n{name}: {len(scenes)} clear scenes since {start}")
        for scene in scenes[-2:]:
            values = plot_indices(scene, as_feature(geometry))
            note = "  <- cloudy over the plot, not used" if is_cloudy(values) else ""
            print(f"  {scene['date']} (scene cloud {scene['cloud_cover']:.1f}%): {values}{note}")

    if et0:
        # Example only: palms 8 m apart, so each has 64 m2.
        litres = litres_per_palm_per_day(et0, plot_area_m2=64, palm_count=1)
        print(f"\nExample: palms 8 m apart need about {litres:.0f} litres each a day this week")


def water_needs(plot: dict, weather: list[dict], today) -> list[dict]:
    """Litres per palm for every day we have weather for, past and forecast."""
    if not plot.get("palm_count"):
        return []
    first = today - timedelta(days=7)
    return [
        {
            "plot_id": plot["id"],
            "day": row["day"],
            "et0_mm": row["et0_mm"],
            "litres_per_palm": round(litres_per_palm_per_day(row["et0_mm"], float(plot["area_m2"]), plot["palm_count"])),
            "is_forecast": row["is_forecast"],
        }
        for row in weather
        if row["day"] >= first.isoformat()
    ]


def run(db: SupabaseRest) -> int:
    today = uae_today()
    start = today - timedelta(days=LOOKBACK_DAYS)
    failures = 0

    plots = db.select("job_plots", "select=id,zone_id,geojson,area_m2,palm_count,irrigation_type")
    centres = {row["zone_id"]: row for row in db.select("zone_centres", "select=zone_id,latitude,longitude")}
    zones = sorted({plot["zone_id"] for plot in plots})
    print(f"{len(plots)} confirmed plots in {len(zones)} zones")

    for zone_id in zones:
        centre = centres.get(zone_id)
        try:
            weather = fetch_daily_weather(centre["latitude"], centre["longitude"])
            db.upsert("weather_daily", [{"zone_id": zone_id, **row} for row in weather], on_conflict="zone_id,day")
        except Exception as error:  # keep going with the other zones
            print(f"Weather failed for zone {zone_id}: {error}")
            failures += 1
            continue

        for plot in (p for p in plots if p["zone_id"] == zone_id):
            try:
                db.upsert("water_needs", water_needs(plot, weather, today), on_conflict="plot_id,day")

                known = {
                    row["scene_id"]
                    for row in db.select("satellite_readings", f"select=scene_id&plot_id=eq.{plot['id']}&scene_date=gte.{start}")
                }
                new, cloudy = [], 0
                for scene in find_scenes(plot["geojson"], start, today):
                    if scene["id"] in known:
                        continue
                    values = plot_indices(scene, as_feature(plot["geojson"]))
                    # Clouds over the plot fake dry soil, so the reading is dropped. It isn't
                    # stored, so the next run asks about the scene again while it is in the window.
                    if is_cloudy(values):
                        cloudy += 1
                        continue
                    values.pop("cloud_share", None)
                    new.append({
                        "plot_id": plot["id"],
                        "scene_id": scene["id"],
                        "scene_date": scene["date"],
                        "cloud_cover": scene["cloud_cover"],
                        **values,
                    })
                db.upsert("satellite_readings", new, on_conflict="plot_id,scene_id")

                alerts = []
                if new:
                    # Three readings: dry soil must show in the newest two, against the one before.
                    history = db.select(
                        "satellite_readings",
                        f"select=plot_id,scene_id,scene_date,ndvi,ndmi,mndwi&plot_id=eq.{plot['id']}&order=scene_date.desc&limit=3",
                    )
                    if history and history[0]["scene_id"] in {row["scene_id"] for row in new}:
                        alerts = detect(history)
                db.insert_new("alerts", alerts, on_conflict="plot_id,kind,scene_id")
                print(f"Plot {plot['id']}: {len(new)} new readings, {cloudy} cloudy left out, {len(alerts)} alerts")
            except Exception as error:  # keep going with the other plots
                print(f"Plot {plot['id']} failed: {error}")
                failures += 1

    return failures


def connect() -> SupabaseRest | None:
    url = os.environ.get("SUPABASE_URL")
    key = os.environ.get("SUPABASE_PUBLISHABLE_KEY")
    email = os.environ.get("JOB_EMAIL")
    password = os.environ.get("JOB_PASSWORD")
    if url and key and email and password:
        return SupabaseRest(url, key, sign_in(url, key, email, password))
    secret = os.environ.get("SUPABASE_SECRET_KEY")
    if url and secret:
        return SupabaseRest(url, secret)
    return None


def main() -> int:
    db = None if "--demo" in sys.argv else connect()
    if db is None:
        if "--demo" not in sys.argv:
            print("Supabase is not set up yet, so this is a demo run.\n")
        run_demo()
        return 0
    return 1 if run(db) else 0


if __name__ == "__main__":
    sys.exit(main())
