/**
 * Satellite imagery for the maps.
 *
 * - `imagery`: the Sentinel-2 cloudless 2025 mosaic by EOX (10 m pixels, no API
 *   key, CC BY-NC-SA 4.0, attribution required).
 * - `closeup`: a sharper image where single palms show, used for the close-up
 *   background and for counting palms. The default is Esri World Imagery
 *   (0.3 to 0.5 m in Liwa, often a few years old). Its terms for apps outside
 *   ArcGIS must be checked before release; nothing from it is stored.
 *
 * Each can be swapped with the NEXT_PUBLIC_IMAGERY_* or NEXT_PUBLIC_CLOSEUP_* variables.
 */
export const imagery = {
  tileUrl:
    process.env.NEXT_PUBLIC_IMAGERY_TILE_URL ??
    "https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2025_3857/default/g/{z}/{y}/{x}.jpg",
  attribution:
    process.env.NEXT_PUBLIC_IMAGERY_ATTRIBUTION ??
    '<a href="https://s2maps.eu" target="_blank" rel="noopener">Sentinel-2 cloudless 2025 by EOX IT Services GmbH</a> (contains modified Copernicus Sentinel data 2025)',
  maxZoom: Number(process.env.NEXT_PUBLIC_IMAGERY_MAX_ZOOM ?? 15),
};

export const closeup = {
  tileUrl:
    process.env.NEXT_PUBLIC_CLOSEUP_TILE_URL ??
    "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
  attribution:
    process.env.NEXT_PUBLIC_CLOSEUP_ATTRIBUTION ??
    "Close-up: Esri World Imagery (Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community)",
  // Liwa has zoom 18 (about 0.55 m); deeper tiles say "Map data not yet available", so the map stretches 18 instead.
  maxZoom: Number(process.env.NEXT_PUBLIC_CLOSEUP_MAX_ZOOM ?? 18),
  /** Zoom the palm counter reads: about 0.55 m a pixel in Liwa. */
  countZoom: 18,
};
