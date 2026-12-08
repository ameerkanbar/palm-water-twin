"""How much water the date palms of a plot need, following FAO-56.

FAO Irrigation and Drainage Paper 56, Table 12, gives date palms a crop
coefficient (Kc) of 0.95 at every growth stage. The crop's water use is
ETc = Kc x ET0, in millimetres a day, and 1 mm over 1 m2 is 1 litre.
"""

from __future__ import annotations

KC_DATE_PALM = 0.95


def crop_et_mm(et0_mm: float, kc: float = KC_DATE_PALM) -> float:
    """Daily water use of the palms (ETc), in mm."""
    return et0_mm * kc


def litres_per_palm_per_day(
    et0_mm: float, plot_area_m2: float, palm_count: int, kc: float = KC_DATE_PALM
) -> float:
    """Water one palm needs a day, sharing the plot area with its neighbours.

    First estimate only: it has no irrigation-efficiency or wetted-area factor
    yet. We agree those with the farmer for each irrigation type (flood, drip,
    bubbler) before the schedule goes out.
    """
    if palm_count <= 0:
        raise ValueError("palm_count must be positive")
    return crop_et_mm(et0_mm, kc) * plot_area_m2 / palm_count
