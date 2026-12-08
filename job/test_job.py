"""Tests for the daily job's own logic. Run: python -m unittest discover -s job"""

from __future__ import annotations

import unittest
from datetime import date
from unittest.mock import patch

from alerts import detect
from run_daily import run, water_needs
from satellite import _cloud_expression, _normalised_difference, is_cloudy
from water_need import litres_per_palm_per_day


def reading(**values):
    base = {"plot_id": "p1", "scene_id": "S2", "scene_date": "2026-12-07", "ndvi": 0.5, "ndmi": 0.2, "mndwi": -0.3}
    return {**base, **values}


def kinds(alerts):
    return [alert["kind"] for alert in alerts]


class WaterNeedTest(unittest.TestCase):
    def test_fao56_litres_per_palm(self):
        # 64 m2 per palm, but the crown covers 20 m2: 4 mm x 0.95 x 20 / 0.85 = 89.4 litres.
        self.assertAlmostEqual(litres_per_palm_per_day(4.0, plot_area_m2=6400, palm_count=100), 89.41, places=2)

    def test_close_palms_share_the_ground(self):
        # 16 m2 per palm is less than a crown's share: 4 mm x 0.95 x 16 = 60.8 litres.
        self.assertAlmostEqual(litres_per_palm_per_day(4.0, plot_area_m2=1600, palm_count=100), 60.8)

    def test_uae_measured_range(self):
        # Measured in the UAE: 60-90 L a day in winter (ET0 about 3.5 mm), up to about 190 in summer (about 9 mm).
        self.assertTrue(60 <= litres_per_palm_per_day(3.5, plot_area_m2=8100, palm_count=100) <= 90)
        self.assertTrue(170 <= litres_per_palm_per_day(9.0, plot_area_m2=8100, palm_count=100) <= 210)

    def test_zero_palms_is_an_error(self):
        with self.assertRaises(ValueError):
            litres_per_palm_per_day(4.0, plot_area_m2=100, palm_count=0)

    def test_needs_skip_plots_without_palm_count(self):
        plot = {"id": "p1", "area_m2": 6400, "palm_count": None}
        self.assertEqual(water_needs(plot, [{"day": "2026-12-07", "et0_mm": 4, "is_forecast": False}], date(2026, 12, 7)), [])

    def test_needs_cover_last_week_and_forecast(self):
        plot = {"id": "p1", "area_m2": 6400, "palm_count": 100}
        weather = [
            {"day": "2026-11-20", "et0_mm": 4, "is_forecast": False},  # too old
            {"day": "2026-12-01", "et0_mm": 4, "is_forecast": False},
            {"day": "2026-12-09", "et0_mm": 5, "is_forecast": True},
        ]
        rows = water_needs(plot, weather, date(2026, 12, 7))
        self.assertEqual([row["day"] for row in rows], ["2026-12-01", "2026-12-09"])
        self.assertEqual(rows[1]["litres_per_palm"], 112)
        self.assertTrue(rows[1]["is_forecast"])


class AlertRulesTest(unittest.TestCase):
    def test_quiet_plot_has_no_alert(self):
        self.assertEqual(detect([reading(), reading(scene_id="S1"), reading(scene_id="S0")]), [])

    def test_no_readings_no_alert(self):
        self.assertEqual(detect([]), [])

    def test_standing_water(self):
        alerts = detect([reading(mndwi=0.12)])
        self.assertEqual(kinds(alerts), ["over_watering"])
        self.assertEqual(alerts[0]["details"]["reason"], "standing_water")

    def test_soil_that_stays_wet(self):
        alerts = detect([reading(ndmi=0.33), reading(scene_id="S1", ndmi=0.2), reading(scene_id="S0", ndmi=0.21)])
        self.assertEqual(alerts[0]["details"]["reason"], "wet_soil")
        self.assertEqual(alerts[0]["details"]["previous_ndmi"], 0.21)

    def test_wet_jump_back_from_one_odd_low_image_is_quiet(self):
        # Moisture dips for one image, then returns to normal: not soil that stays wet.
        history = [reading(ndmi=0.2), reading(scene_id="S1", ndmi=0.05), reading(scene_id="S0", ndmi=0.2)]
        self.assertEqual(detect(history), [])

    def test_one_dry_image_is_not_enough(self):
        dry = reading(ndmi=-0.05, ndvi=0.42)
        self.assertEqual(detect([dry, reading(scene_id="S1", ndvi=0.5)]), [])
        self.assertEqual(detect([dry, reading(scene_id="S1", ndvi=0.5), reading(scene_id="S0", ndvi=0.5)]), [])

    def test_dry_soil_in_two_images_in_a_row(self):
        history = [
            reading(ndmi=-0.05, ndvi=0.42),
            reading(scene_id="S1", scene_date="2026-12-02", ndmi=-0.03, ndvi=0.44),
            reading(scene_id="S0", scene_date="2026-11-27", ndvi=0.5),
        ]
        alerts = detect(history)
        self.assertEqual(kinds(alerts), ["dry_soil"])
        self.assertEqual(alerts[0]["scene_id"], "S2")
        self.assertEqual(alerts[0]["details"]["previous_scene_date"], "2026-12-02")

    def test_dry_alert_is_not_repeated_on_the_next_image(self):
        # Still dry, but the green has stopped fading against the reading before.
        history = [reading(ndmi=-0.05, ndvi=0.42), reading(scene_id="S1", ndmi=-0.05, ndvi=0.42), reading(scene_id="S0", ndmi=-0.03, ndvi=0.44)]
        self.assertEqual(detect(history), [])

    def test_test_farm_dip_on_22_october_raises_nothing(self):
        # Real readings of our test farm's west half: a dip on 22 Oct with no cloud, normal on 27 Oct.
        before = reading(scene_id="S-1017", scene_date="2026-10-17", ndvi=0.3, ndmi=0.0, mndwi=-0.4)
        dip = reading(scene_id="S-1022", scene_date="2026-10-22", ndvi=0.1501, ndmi=-0.084, mndwi=-0.4048)
        after = reading(scene_id="S-1027", scene_date="2026-10-27", ndvi=0.3086, ndmi=-0.0043, mndwi=-0.4002)
        self.assertEqual(detect([dip, before]), [])
        self.assertEqual(detect([after, dip, before]), [])

    def test_missing_values_raise_nothing(self):
        self.assertEqual(detect([reading(ndvi=None, ndmi=None, mndwi=None), reading(scene_id="S1"), reading(scene_id="S0")]), [])


class SatelliteTest(unittest.TestCase):
    def test_offset_removed_for_new_baselines(self):
        self.assertEqual(_normalised_difference("B08", "B04", 1000), "(B08-B04)/(B08+B04-2000)")
        self.assertEqual(_normalised_difference("B08", "B04", 0), "(B08-B04)/(B08+B04)")

    def test_cloud_share_counts_cloud_and_shadow_classes(self):
        self.assertEqual(_cloud_expression(), "where((SCL==3)|(SCL==8)|(SCL==9)|(SCL==10),1,0)")

    def test_cloudy_readings(self):
        self.assertTrue(is_cloudy({"cloud_share": 0.98}))
        self.assertFalse(is_cloudy({"cloud_share": 0.05}))
        self.assertFalse(is_cloudy({"cloud_share": None}))
        self.assertFalse(is_cloudy({}))


class FakeDb:
    """Just enough of SupabaseRest for run(): one zone, one plot, its stored readings."""

    def __init__(self, readings):
        self.readings = list(readings)
        self.written = {}

    def select(self, table, query):
        if table == "job_plots":
            ring = [[53.71, 23.16], [53.711, 23.16], [53.711, 23.161], [53.71, 23.161], [53.71, 23.16]]
            return [{"id": "p1", "zone_id": "z1", "geojson": {"type": "Polygon", "coordinates": [ring]},
                     "area_m2": 6400, "palm_count": 100, "irrigation_type": "flood"}]
        if table == "zone_centres":
            return [{"zone_id": "z1", "latitude": 23.16, "longitude": 53.71}]
        newest_first = sorted(self.readings, key=lambda r: r["scene_date"], reverse=True)
        return newest_first[:3] if "limit=3" in query else newest_first

    def upsert(self, table, rows, on_conflict):
        self.written.setdefault(table, []).extend(rows)
        if table == "satellite_readings":
            self.readings.extend(rows)

    def insert_new(self, table, rows, on_conflict):
        self.written.setdefault(table, []).extend(rows)


class RunTest(unittest.TestCase):
    weather = [{"day": "2026-11-17", "et0_mm": 4.0, "is_forecast": False}]

    def run_with(self, db, scene, values):
        with patch("run_daily.uae_today", return_value=date(2026, 11, 17)), \
                patch("run_daily.fetch_daily_weather", return_value=self.weather), \
                patch("run_daily.find_scenes", return_value=[scene]), \
                patch("run_daily.plot_indices", return_value=dict(values)):
            return run(db)

    def test_cloudy_image_is_left_out_and_raises_no_alert(self):
        # 16 Nov 2026 at our test farm: clouds over 98% of it, greenness down to 0.10.
        db = FakeDb([reading(scene_id="S0", scene_date="2026-11-01"), reading(scene_id="S1", scene_date="2026-11-08")])
        scene = {"id": "S16", "date": "2026-11-16", "cloud_cover": 7.0, "baseline": "05.11"}
        failures = self.run_with(db, scene, {"ndvi": 0.0997, "ndmi": -0.0496, "mndwi": -0.2258, "cloud_share": 0.98})
        self.assertEqual(failures, 0)
        self.assertEqual(db.written.get("satellite_readings", []), [])
        self.assertEqual(db.written.get("alerts", []), [])

    def test_clear_image_is_stored_without_the_cloud_share(self):
        db = FakeDb([reading(scene_id="S0", scene_date="2026-11-01", ndvi=0.5, ndmi=0.01),
                     reading(scene_id="S1", scene_date="2026-11-08", ndvi=0.42, ndmi=-0.02)])
        scene = {"id": "S16", "date": "2026-11-16", "cloud_cover": 1.0, "baseline": "05.11"}
        self.run_with(db, scene, {"ndvi": 0.41, "ndmi": -0.03, "mndwi": -0.4, "cloud_share": 0.0})
        stored = db.written["satellite_readings"]
        self.assertEqual([row["scene_id"] for row in stored], ["S16"])
        self.assertNotIn("cloud_share", stored[0])
        # Dry in the last two clear images, against the one before: the alert goes out.
        self.assertEqual(kinds(db.written["alerts"]), ["dry_soil"])


if __name__ == "__main__":
    unittest.main()
