"""Over-watering and dry-soil alerts from satellite readings.

FIRST RULES, to be tuned with the moisture-signal test on the pilot farm.
Satellite images show signs, not litres: standing water and wet soil after
too much water, dry soil and fading green after too little.

The job drops readings that clouds hide, but one image can still be off with
no cloud to blame: on 22 Oct 2026 our test farm's greenness halved for a
single image. So no single odd image may raise an alert by itself: dry soil
must show in two images in a row, and a wet jump is measured from the wetter
of the two readings before it.
"""

from __future__ import annotations

# MNDWI above this means open water in part of the plot.
STANDING_WATER_MNDWI = 0.0
# NDMI rising this much since the readings before means soil that stays wet.
WET_JUMP_NDMI = 0.10
# NDMI below this, with green fading by at least DRY_NDVI_DROP, means dry soil.
DRY_NDMI = 0.0
DRY_NDVI_DROP = 0.05


def _dry_and_fading(reading: dict, base_ndvi: float) -> bool:
    ndmi, ndvi = reading.get("ndmi"), reading.get("ndvi")
    return ndmi is not None and ndvi is not None and ndmi < DRY_NDMI and base_ndvi - ndvi >= DRY_NDVI_DROP


def detect(history: list[dict]) -> list[dict]:
    """Alerts for the newest reading of one plot.

    `history` holds the plot's clear readings, newest first; the rules look at
    the newest three.
    """
    if not history:
        return []
    latest, before = history[0], history[1:3]
    found = []

    mndwi, ndmi = latest.get("mndwi"), latest.get("ndmi")
    earlier_ndmi = [r["ndmi"] for r in before if r.get("ndmi") is not None]
    if mndwi is not None and mndwi > STANDING_WATER_MNDWI:
        found.append(("over_watering", {"reason": "standing_water", "mndwi": mndwi}))
    elif ndmi is not None and earlier_ndmi and ndmi - max(earlier_ndmi) >= WET_JUMP_NDMI:
        found.append(("over_watering", {"reason": "wet_soil", "ndmi": ndmi, "previous_ndmi": max(earlier_ndmi)}))

    # Dry soil in the newest two readings, both against the reading before them.
    if len(history) >= 3 and history[2].get("ndvi") is not None:
        previous, base = history[1], history[2]
        if _dry_and_fading(latest, base["ndvi"]) and _dry_and_fading(previous, base["ndvi"]):
            found.append(("dry_soil", {
                "reason": "dry_and_fading", "ndmi": ndmi, "ndvi": latest["ndvi"],
                "previous_scene_date": previous["scene_date"], "previous_ndmi": previous["ndmi"],
                "previous_ndvi": previous["ndvi"], "base_ndvi": base["ndvi"],
            }))

    return [
        {"plot_id": latest["plot_id"], "kind": kind, "scene_id": latest["scene_id"],
         "scene_date": latest["scene_date"], "details": details}
        for kind, details in found
    ]
