"""How much water the date palms of a plot need, following FAO-56.

FAO Irrigation and Drainage Paper 56, Table 12, gives date palms a crop
coefficient (Kc) of 0.95 at every growth stage. The crop's water use is
ETc = Kc x ET0, in millimetres a day, and 1 mm over 1 m2 is 1 litre.

That Kc is for a full canopy. A palm grove is not one: each crown shades only
part of the ground around the tree, and drip or bubbler water wets only that
part. FAO-56 (chapter 9) and Keller and Karmeli (1974) scale the water use by
the ground the crowns cover: Kr = cover / 0.85, at most 1. So each palm counts
its crown's area (divided by 0.85), not all the ground around it.

A mature palm's crown is about 5 m across, so about 20 m2. With that, the
numbers match what date palms were measured to use in the UAE: 60 to 90
litres a day in winter and up to about 190 in summer (Al-Muaini et al.,
"Irrigation management with saline groundwater of a date palm cultivar in the
hyper-arid United Arab Emirates", Agricultural Water Management, 2019; ICBA
field data). Counting all the ground gave 300 to 400 litres in December,
more than farmers apply in summer.
"""

from __future__ import annotations

KC_DATE_PALM = 0.95
# Ground shaded by one mature palm's crown, about 5 m across.
CROWN_AREA_M2 = 20.0
# Keller and Karmeli: water use reaches the full-canopy rate at 85% cover.
FULL_COVER = 0.85


def crop_et_mm(et0_mm: float, kc: float = KC_DATE_PALM) -> float:
    """Daily water use of a full palm canopy (ETc), in mm."""
    return et0_mm * kc


def area_per_palm_m2(plot_area_m2: float, palm_count: int) -> float:
    """The ground one palm draws water from: its crown's share, or less where palms stand close."""
    if palm_count <= 0:
        raise ValueError("palm_count must be positive")
    return min(plot_area_m2 / palm_count, CROWN_AREA_M2 / FULL_COVER)


def litres_per_palm_per_day(
    et0_mm: float, plot_area_m2: float, palm_count: int, kc: float = KC_DATE_PALM
) -> float:
    """Water one mature palm uses a day, in litres.

    The net need, what the palm takes up. Drip loses a little on top of it,
    flood a lot more; that is agreed with the farmer for each irrigation type.
    """
    return crop_et_mm(et0_mm, kc) * area_per_palm_m2(plot_area_m2, palm_count)
