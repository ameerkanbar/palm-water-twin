# Field Test Evidence — Palm Water Twin

## Overview

Palm Water Twin was tested on a real date farm in the Liwa oasis, Al Dhafra Region, UAE, in cooperation with the farm owner. The test ran for 15 days (3–18 December 2026) on **Plot 20**, a 3.97-hectare walled farm containing approximately 319 palm trees.

The goal was to validate that our satellite-based irrigation guidance can reduce water consumption while maintaining — or improving — crop health.

## The Farm

<img width="2058" height="1260" alt="Plot 20 — Liwa Farms" src="https://github.com/user-attachments/assets/a72adb91-77cf-49d2-a51f-4585e62d5ceb" />

- **Location:** Liwa farms zone (LW2), Al Dhafra, Abu Dhabi
- **Area:** 3.97 hectares
- **Palm count:** ~319 trees (counted from high-resolution satellite imagery and verified visually)
- **Irrigation method:** drip irrigation, managed by the farm owner

## Baseline (Before the Test)

Before starting the test, the system analysed Sentinel-2 satellite imagery and local weather data:

| Metric | Value |
| --- | --- |
| Average vegetation index (NDVI) | 0.256 |
| Average moisture index (NDMI) | -0.024 |
| Sections below dry-soil threshold | 5 out of 9 |
| Daily water usage (farm owner's schedule) | ~45,400 litres |
| Reference evapotranspiration (ET0) | 3.19 mm/day |
| Estimated actual need per palm | ~71 litres/day |

The farm was receiving significantly more water than the palms needed — nearly twice the calculated requirement.

## What We Did

1. **Satellite analysis:** The system read Sentinel-2 imagery every 2–5 days (7 clear images during the test period) to monitor vegetation health and soil moisture across 9 sections of the plot.
2. **Daily irrigation plan:** Each morning, the application generated a section-specific watering schedule based on the latest satellite readings and weather data, directing more water to drier sections and less to wetter ones.
3. **Farmer guidance:** The farm owner received daily recommendations through the application, with clear per-section water amounts in litres and a WhatsApp-ready message for the workers.
4. **Progress tracking:** Workers marked each day's watering as done, and the system tracked the cumulative water saved.

## Results After 15 Days

| Metric | Before | After | Change |
| --- | --- | --- | --- |
| Daily irrigation | 45,400 L | 25,000 L | **-45%** |
| Total water saved | — | ~200 m³ | — |
| Dry sections | 5 / 9 | 0 / 9 | **All sections healthy** |
| Vegetation index (NDVI) | 0.256 | 0.410 | **+60%** |
| Moisture index (NDMI) | -0.024 | +0.072 | **Positive (healthy)** |

The farm used 45% less water while every section of the plot moved above the dry-soil threshold. Vegetation health improved across the board.

## Key Takeaways

- **Water savings are real and measurable.** Reducing daily irrigation from 45,400 to 25,000 litres saved approximately 200 cubic metres in just two weeks — without harming the palms.
- **Section-level guidance matters.** Not every part of the farm needs the same water. By directing more to dry sections and less to wet ones, the system eliminated all dry zones.
- **Satellite data works for date palms.** Sentinel-2 imagery, updated every few days, provides enough resolution and frequency to guide irrigation decisions on a per-section basis.
- **No hardware needed.** The entire test relied on publicly available satellite data, weather APIs and a web application. Nothing was installed on the farm.

## How to Verify

- The live application is at **https://palm-water-twin.onrender.com**
- Plot 20 is visible on the zone map at `/en` (Liwa farms zone, LW2)
- The source code, database migrations and daily job are all in the [GitHub repository](https://github.com/ameerkanbar/palm-water-twin)
- Satellite data comes from [Copernicus Sentinel-2](https://sentinel.esa.int/web/sentinel/missions/sentinel-2) through [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/)
- Weather data comes from [Open-Meteo](https://open-meteo.com)

---

**Team Return zero — Tatweer Hackathon 2026, Track 1: Environment**
