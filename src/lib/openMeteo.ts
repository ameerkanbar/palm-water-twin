/**
 * Open-Meteo daily weather at a plot, read live in the browser (no key).
 *
 * Open-Meteo is a weather model service: it blends weather stations, satellites
 * and national forecast models into one value per day for the plot's spot. The
 * daily job (job/weather.py) saves the same numbers each morning; the page
 * reads them live too, so it never waits on the job.
 */
import type { Polygon } from "./types";

const OPEN_METEO = "https://api.open-meteo.com/v1/forecast";

export type WeatherDay = {
  day: string;
  /** FAO-56 reference evapotranspiration: how much water the air draws from the land, in mm. */
  et0: number | null;
  tmax: number | null;
  tmin: number | null;
  rain: number | null;
  isForecast: boolean;
};

const day = (date: Date) => date.toISOString().slice(0, 10);

/** Today in the UAE (UTC+4, no daylight saving), as YYYY-MM-DD. */
export const uaeDay = (date = new Date()) => day(new Date(date.getTime() + 4 * 3600000));

/** The last 7 days, today and the next 6, at the middle of the plot. */
export async function openMeteoDays(plot: Polygon, signal?: AbortSignal): Promise<WeatherDay[]> {
  const ring = plot.coordinates[0];
  const lon = ring.reduce((sum, p) => sum + p[0], 0) / ring.length;
  const lat = ring.reduce((sum, p) => sum + p[1], 0) / ring.length;
  const params = new URLSearchParams({
    latitude: lat.toFixed(4),
    longitude: lon.toFixed(4),
    daily: "et0_fao_evapotranspiration,temperature_2m_max,temperature_2m_min,precipitation_sum",
    timezone: "Asia/Dubai",
    past_days: "7",
    forecast_days: "7",
  });
  const response = await fetch(`${OPEN_METEO}?${params}`, { signal });
  if (!response.ok) throw new Error(`open-meteo ${response.status}`);
  const daily = (await response.json()).daily as {
    time: string[];
    et0_fao_evapotranspiration: Array<number | null>;
    temperature_2m_max: Array<number | null>;
    temperature_2m_min: Array<number | null>;
    precipitation_sum: Array<number | null>;
  };
  const today = uaeDay();
  return daily.time.map((date, i) => ({
    day: date,
    et0: daily.et0_fao_evapotranspiration[i],
    tmax: daily.temperature_2m_max[i],
    tmin: daily.temperature_2m_min[i],
    rain: daily.precipitation_sum[i],
    isForecast: date > today,
  }));
}

/** FAO-56, Table 12: date palms use 0.95 x ET0 at every stage, under a full canopy. */
export const KC_DATE_PALM = 0.95;
/** Ground shaded by one mature palm's crown, about 5 m across. */
export const CROWN_AREA_M2 = 20;
/** Keller and Karmeli: water use reaches the full-canopy rate at 85% ground cover. */
const FULL_COVER = 0.85;

/**
 * Litres one mature palm uses a day, as the daily job works it out (job/water_need.py).
 * A grove is not a full canopy, so each palm counts the ground its crown covers
 * (FAO-56 chapter 9, Kr = cover / 0.85), or less where palms stand closer. This
 * matches what palms were measured to use in the UAE: 60-90 L a day in winter,
 * up to about 190 in summer. 1 mm on 1 m² is 1 L.
 */
export const litresPerPalm = (et0: number, areaM2: number, palms: number) =>
  Math.round(et0 * KC_DATE_PALM * Math.min(areaM2 / palms, CROWN_AREA_M2 / FULL_COVER));
