"""Sentinel-2 L2A scenes and per-plot indices from Microsoft Planetary Computer.

No API key is needed. Pixels are 10 m (B11 is 20 m). For each plot and scene
we ask the Planetary Computer data API for the mean of three indices:

- NDVI  (B08, B04): greenness of the palms
- NDMI  (B8A, B11): moisture in plants and soil
- MNDWI (B03, B11): open or standing water

The same request returns the share of the plot hidden by cloud, from the
scene classification layer (SCL). A scene can be clear overall and still
cloudy over one farm: on 16 Nov 2026 clouds covered 98% of our test farm,
and its greenness dropped from 0.30 to 0.10.
"""

from __future__ import annotations

import json
import urllib.parse
import urllib.request
from datetime import date

STAC_SEARCH_URL = "https://planetarycomputer.microsoft.com/api/stac/v1/search"
DATA_API_URL = "https://planetarycomputer.microsoft.com/api/data/v1"
COLLECTION = "sentinel-2-l2a"

INDICES = {
    "ndvi": ("B08", "B04"),
    "ndmi": ("B8A", "B11"),
    "mndwi": ("B03", "B11"),
}

# From processing baseline 04.00 (25 Jan 2022), L2A reflectance values carry
# a +1000 offset. It must come off before a normalised difference.
OFFSET_BASELINE = "04.00"
REFLECTANCE_OFFSET = 1000

# SCL classes that hide the ground: cloud shadow, cloud of medium and high
# probability, and thin cirrus.
CLOUD_CLASSES = (3, 8, 9, 10)
# A reading counts only if clouds cover at most this share of the plot.
MAX_CLOUD_SHARE = 0.10


def _post_json(url: str, body: dict) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.load(response)


def find_scenes(
    geometry: dict, start: date, end: date, max_cloud_cover: float = 20
) -> list[dict]:
    """Scenes over the geometry between two dates, oldest first."""
    url = STAC_SEARCH_URL
    body: dict = {
        "collections": [COLLECTION],
        "intersects": geometry,
        "datetime": f"{start.isoformat()}T00:00:00Z/{end.isoformat()}T23:59:59Z",
        "query": {"eo:cloud_cover": {"lt": max_cloud_cover}},
        "sortby": [{"field": "properties.datetime", "direction": "asc"}],
        "limit": 100,
    }
    items: list[dict] = []
    while True:
        page = _post_json(url, body)
        items += page["features"]
        next_link = next(
            (link for link in page.get("links", []) if link.get("rel") == "next"), None
        )
        if not next_link or len(items) >= 500:
            break
        url = next_link["href"]
        body = next_link.get("body", body)

    return [
        {
            "id": item["id"],
            "date": item["properties"]["datetime"][:10],
            "cloud_cover": item["properties"].get("eo:cloud_cover"),
            "baseline": item["properties"].get("s2:processing_baseline", "00.00"),
        }
        for item in items
    ]


def _normalised_difference(a: str, b: str, offset: int) -> str:
    # ((a - offset) - (b - offset)) / ((a - offset) + (b - offset))
    if offset:
        return f"({a}-{b})/({a}+{b}-{2 * offset})"
    return f"({a}-{b})/({a}+{b})"


def _cloud_expression() -> str:
    # 1 where the classification says cloud or cloud shadow, else 0: its mean is the cloudy share.
    return "where(" + "|".join(f"(SCL=={c})" for c in CLOUD_CLASSES) + ",1,0)"


def is_cloudy(values: dict) -> bool:
    """True when clouds hide too much of the plot for its indices to mean anything."""
    share = values.get("cloud_share")
    return share is not None and share > MAX_CLOUD_SHARE


def plot_indices(scene: dict, feature: dict) -> dict[str, float | None]:
    """Mean NDVI, NDMI and MNDWI of one plot (a GeoJSON Feature) in one scene,
    and cloud_share: the part of the plot under cloud, from 0 to 1."""
    offset = REFLECTANCE_OFFSET if scene["baseline"] >= OFFSET_BASELINE else 0
    expressions = {
        name: _normalised_difference(a, b, offset) for name, (a, b) in INDICES.items()
    }
    expressions["cloud_share"] = _cloud_expression()
    query = urllib.parse.urlencode(
        {
            "collection": COLLECTION,
            "item": scene["id"],
            "expression": ";".join(expressions.values()),
            "asset_as_band": "True",
        }
    )
    result = _post_json(f"{DATA_API_URL}/item/statistics?{query}", feature)
    statistics = result["properties"]["statistics"]

    values: dict[str, float | None] = {}
    for position, (name, expression) in enumerate(expressions.items()):
        stats = statistics.get(expression) or list(statistics.values())[position]
        mean = stats.get("mean")
        values[name] = None if mean is None else round(mean, 4)
    return values
