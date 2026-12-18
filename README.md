# Palm Water Twin

Satellite-guided watering schedules for date farms in the Liwa oasis, Al Dhafra, UAE.

**Tatweer Hackathon 2026 · Track 1: Environment · Team Return zero**

## Try it

- **Demo video (1:26):** https://youtu.be/Q3wm4XzqymU
- **Live app:** https://palm-water-twin.onrender.com (English `/en`, Arabic `/ar`, Urdu `/ur`). When nobody has opened it for a while, the first page can take up to a minute to wake up.
- **Without an account:** browse the zone map on the home page, open any plot, press **Count the palms**, and switch the map to the newest Sentinel-2 greenness or moisture layer.
- **With an account:** create one on the sign-in page, request a plot with a document, and follow it in the control panel: the plot page with today's litres per palm and the plan by section, Today with the Done button, alerts and the WhatsApp message for the worker.
- **Code:** everything in this repository runs locally too, see [Run it locally](#run-it-locally).

## The problem

Many Liwa date farms water by habit, not by need.

- Environment Agency – Abu Dhabi research found farmers giving palms more than twice the water they need ([The National, 2014](https://thenationalnews.com/uae/environment/two-and-a-half-times-more-water-used-to-irrigate-palm-trees-than-needed-1.468588)).
- Groundwater has dropped more than 15 metres in some areas of the emirate ([EAD at FAO GSOWA23](https://fao.org/fileadmin/user_upload/GSP/GSOWA23/GSOWA23_Presentations/DAY_2/Theme2-03-_Bayan_Athamneh-GSOWA23-_Abu_Dhabi_s_Integrated_Approach.pdf)).
- About 60% of Al Dhafra's surface soil samples show very high salinity ([FAO and EAD](https://www.fao.org/fileadmin/user_upload/GSP/INSAS/1st_meeting/insas_United_Arab_Emirates-_updated_version.pdf)).

## What we are building

The zone is split into numbered plots on a satellite map, right on the home page. Anyone can browse it. A plot owner logs in, taps their plot and sends their name, the plot number in the registry and an ownership document. The plot turns **yellow** while the team checks the request, then **grey** once it is confirmed, and it joins the owner's account. From then on the owner and their workers get a daily amount of water per palm from the weather, satellite readings of the plot, alerts, and a Done button. An owner whose land is not on the map yet draws it and sends the same details; the team checks the outline against the site plan and adds it as their plot. Nothing has to be installed on the farm.

| Part | Status |
| --- | --- |
| Zone map with numbered plots (white available, yellow under review, grey taken) | Works |
| Log in and create an account (email and password) | Works |
| Plot request: name, registry number and ownership document in a private store | Works |
| One sign-in page and one control panel for everyone; the role decides which pages it shows | Works |
| Map layers: a close-up image where single palms show, Sentinel-2 2025, and the newest Sentinel-2 greenness or moisture | Works |
| Count the palms on any plot or green area, from the close-up image, in the browser | Works; the close-up's licence is to be confirmed before release |
| Farms seen from space: every green area in Al Dhafra's farming belt with its size, greenness and moisture (`npm run farms`) | A data file only; the zone map shows just the zone's own plots |
| Water saved so far, live on the home page: only totals, from every Done a worker presses | Works |
| Land requests: an owner whose land is not on the map draws it and sends their documents; a super admin corrects the outline (moving corners on the map, or typing the exact corners from the site plan in UTM or degrees), then adds it to a zone as their plot, or turns it down with a reason. The palms on the new plot are counted when it is added, so its water starts the next morning | Works |
| Admins: check requests and open documents, confirm or turn down with a reason | Works |
| Super admins: everything above, plus revoking, all plots with their owners, drawing and numbering plots, new zones, the team and the daily job | Works |
| My plots, plot details, Today with the Done button, alerts, workers, water saved | Works |
| Daily job: weather (ET0), Sentinel-2 readings, litres per palm per day, alerts | Works, with first alert rules to tune on the pilot farm |
| Sending the plan to the workers | A ready WhatsApp message: the week from the plot page, and today's amount from Today in English, Arabic or Urdu |
| Languages | English, Arabic and Urdu (for the farm workers, many of whom come from South Asia) |

### Screenshots

The plot owner's view, with the sample data on plot LW2-005.

![Home page: the water saved so far by the farms using the app, above the zone map](docs/screenshots/home-impact-map.jpg)

![A plot's watering plan: each section's litres for the day, orange drier and blue wetter than the rest of the plot](docs/screenshots/plot-watering-plan.jpg)

![Today in Urdu, with the Done button and a ready WhatsApp message for the worker](docs/screenshots/today-urdu-whatsapp.jpg)

## Changes since Milestone 2

At Milestone 2 (10 December) the zone map, plot requests, the control panel and the daily job worked on sample plots. Since then:

- **A real zone instead of sample plots.** The Liwa farms zone (LW2) has one plot for each real walled farm block north of Liwa, traced on the close-up image. The sample zone is retired, and the map shows only the zone's own plots.
- **Land that is not on the map.** An owner draws their land and sends their documents. A super admin corrects the outline by moving its corners on the map, or by typing the exact corners from the site plan in UTM or degrees, then adds it to a zone as the owner's plot. Its palms are counted when it is added, so its water starts the next morning.
- **A better water figure.** Litres per palm now count only the ground one palm's crown covers (FAO-56 chapter 9, for orchards), not the whole plot divided by the number of palms. The old way gave 300 to 400 L a day in December; now it is 60 to 90 L in winter and up to about 190 L in summer, close to what date palms were measured to use in the UAE.
- **A plan by section.** The plot page splits each plot into 3 x 3 parts and gives each part its own litres from the newest clear Sentinel-2 moisture reading: drier parts get more, wetter parts less. It shows the whole plot's litres too, and warns when the current amount is implausible for one palm.
- **Live weather on the plot page,** from Open-Meteo: today's ET0 and temperature, and the days ahead.
- **Urdu for the farm workers,** many of whom come from South Asia, next to English and Arabic, with a ready WhatsApp message of today's amount in each language.
- **Water saved, live on the home page.** Only totals, from every Done a worker presses, never who saved it.
- **One control panel for every role,** with a side menu and an overview, sessions kept in cookies, and logging out of one browser only.
- **Alerts you can hear,** with a sound of their own, and a site icon for phones.
- **Deployed on Render** from a Blueprint (`render.yaml`), so the judges can open it.
- **A demo video** with narration, and a simulated test on a real plot (below).

### Details we did not cover before

- **Clouds do not raise false alarms.** Each reading measures how much of the plot the scene classification layer marks as cloud or shadow, and drops readings above 10%. On 16 Nov 2026 clouds covered 98% of a Liwa test farm and would have raised a false dry-soil alert.
- **Two images must agree.** One image can be off with no cloud, so a dry-soil alert needs two images in a row.
- **Sentinel-2 passes over Liwa every 2 to 5 days.** Plot 20 had 7 clear images between 21 November and 16 December, so the plan by section is never more than a few days old.
- **The palm count is checked by eye.** On a walled Liwa farm it found 354 palms where a check by eye found one mark on each crown. It runs in the browser and stores nothing from the close-up image.
- **Privacy by design.** Visitors see plot shapes and colours, never who owns a plot. Ownership documents sit in a private store, and the team opens them with links that expire after two minutes. Every rule is enforced in the database, not only in the screens.

## Simulation Test on Plot 20

### Satellite-Based Irrigation Optimization in Liwa Farms

This test demonstrates how our application uses satellite imagery and environmental data to monitor agricultural conditions, estimate palm water requirements, and generate optimized irrigation schedules.

![Plot 20 irrigation analysis]<img width="2058" height="1260" alt="plot20" src="https://github.com/user-attachments/assets/a72adb91-77cf-49d2-a51f-4585e62d5ceb" />

- **Real agricultural plot:** Plot 20 is a 3.97-hectare walled farm in the Liwa farms zone, containing approximately 319 palm trees.
- **Satellite-based monitoring:** The system analyzes Sentinel-2 satellite imagery to calculate vegetation health (NDVI) and moisture conditions (NDMI) across the farm. The baseline satellite data shows an average NDVI of 0.256 and NDMI of -0.024, with 5 out of 9 monitored sections classified below the dry-soil threshold.
- **Water requirement calculation:** Using Liwa's reference evapotranspiration (ET0) of 3.19 mm, the application estimates the daily water requirement for the 319 palm trees at approximately 22,700 litres, equivalent to 71 litres per palm.
- **Automated irrigation scheduling:** Based on the calculated water requirements and moisture distribution, the application generates a daily watering plan that adjusts water allocation according to the conditions of each farm section.

### Results of the 15-Day Simulation

The simulation demonstrates how the irrigation recommendation changes as the application optimizes water distribution across the farm.

Over the simulated period (3–18 December 2026):

- Daily irrigation allocation decreases from 45,400 to 25,000 litres, representing a 45% reduction.
- Estimated water savings reach approximately 200 m³ over the period.
- The number of sections classified as dry decreases from 5 to 0.
- Average vegetation greenness (NDVI) increases from 0.256 to 0.410.
- Moisture index (NDMI) improves from -0.024 to +0.072.

### Key System Capabilities Demonstrated

The simulation demonstrates three important capabilities of the application:

1. **Satellite-driven monitoring:** Automatically identifies variations in vegetation health and soil moisture across different sections of a farm.
2. **Intelligent irrigation scheduling:** Calculates daily water requirements and generates section-specific watering recommendations instead of relying on fixed irrigation timers.
3. **Actionable farmer recommendations:** Converts satellite analysis into practical instructions, helping farmers understand which sections need water and how much irrigation they should receive.

### Project Outcome

This simulation demonstrates how satellite imagery, environmental data, and intelligent irrigation scheduling can work together to reduce unnecessary water consumption while supporting healthier and more consistent palm growth.
## How it works

- **App** (`src/`): Next.js 16, English at `/en`, Arabic at `/ar` and Urdu at `/ur` (for the farm workers, many of whom come from South Asia; the Urdu text still needs a check by a native reader). MapLibre GL draws the plots over Sentinel-2 imagery; Terra Draw draws new plots in the control panel. Data is read with SWR.
- **Database** (`supabase/migrations/`): Supabase Postgres with PostGIS. Every table has Row Level Security:
  - visitors see plot shapes, numbers and colours, never who owns a plot;
  - owners see only their own requests, plots and water data;
  - admins (`team_members` role `admin`) see every request with its document and decide it, nothing else;
  - super admins (role `super_admin`) can do everything, including managing the team;
  - the daily job logs in as its own account (role `job`) and can only write water data.
- **Actions that change a request** (confirm, turn down, withdraw, revoke) and the plot tools are database functions that check who is calling. Helper functions live in a `private` schema that the API does not expose.
- **Documents**: the private `ownership-documents` bucket, one folder per account, PDF or photo up to 10 MB. The team opens them with links that expire after two minutes.
- **Daily job** (`job/`): Python, standard library only, run every morning at 07:00 UAE time by GitHub Actions (`.github/workflows/daily-job.yml`).
- **Water need**: ET0 from Open-Meteo times the date palm crop coefficient (Kc = 0.95, [FAO-56 Table 12](https://www.fao.org/4/x0490e/x0490e0b.htm)), times the ground one palm's crown covers (about 20 m², divided by 0.85, as FAO-56 chapter 9 does for orchards), or the area per palm where palms stand closer. That gives 60–90 L a day in winter and up to about 190 L in summer, what date palms were measured to use in the UAE.
- **Close-up and palm counting** (`src/lib/palmCount.ts`, `src/lib/closeupCount.ts`): the close-up background is Esri World Imagery (0.3 to 0.5 m, often a few years old). "Count the palms" reads it at map zoom 18 (about 0.55 m a pixel) in the browser, scores each pixel for darkness plus excess green, smooths it and keeps one peak per crown inside the plot outline. On a walled Liwa farm it found 354 palms where a check by eye found one mark on each crown. Nothing from the close-up is stored.
- **Farms seen from space** (`scripts/farms-from-space.mjs`): from the newest clear Sentinel-2 image of the last 20 days at each spot, every patch with NDVI of 0.2 or more and at least 1 ha in the inland belt from Ghayathi to Liwa is outlined, measured and ranked by moisture against the others. The result is a static file, `public/data/al-dhafra-farms.json`. Pixels are 17.6 m, so farms that touch join into one area.
- **Live layers** (`src/lib/sentinel.ts`): greenness and moisture tiles of the same kind of mosaic, drawn by Planetary Computer for whatever part of Al Dhafra is in view.
- **Satellite indices**: Sentinel-2 L2A from Microsoft Planetary Computer. NDVI (B08, B04) for greenness, NDMI (B8A, B11) for moisture, MNDWI (B03, B11) for standing water. The reflectance offset of processing baseline 04.00 and later is removed first.
- **Clouds and odd images**: the same request measures how much of the plot the scene classification layer (SCL) marks as cloud or cloud shadow. Readings with more than 10% are left out: on 16 Nov 2026 clouds covered 98% of a Liwa test farm and would have raised a false dry-soil alert. One image can also be off with no cloud, so a dry-soil alert needs two images in a row, and a wet-soil jump is measured from the wetter of the two readings before it.

## Roles and the control panel

Everyone signs in on the same page (`/en/login`, `/ar/login`) and works in the same control panel, with a side menu. The account's role decides which pages the menu shows and where it opens: admins and super admins land on the team pages (`/en/dashboard`, `/ar/dashboard`), everyone else on their plots (`/en/my`). A user who opens a team page's address is sent to their plots. The roles are checked in the database, not only in the screens:

| Role | Sees and does |
| --- | --- |
| User (no team role) | **My farm**: their plots and requests, Today with the Done button, alerts, Choose a plot (the zone map, to request a plot) and Add my land (draw land that is not on the map yet). |
| Admin | My farm, plus **Plot requests** with their documents: confirm, or turn down with a reason. Nothing else. |
| Super admin | Everything: plot requests and revoking, land requests (correct the outline on the map or from the site plan's coordinates, then add it to a zone as the owner's plot), the overview, all plots with owners and water data, drawing, numbering and removing plots, new zones, the team (add, change role, remove) and the daily job. There is always at least one super admin. |

Logging out ends the session on this device only.

A new team member first creates an account on the website; a super admin then adds their email in **Team**.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the Supabase URL and publishable key
npm run dev
```

Open http://localhost:3000/en (or `/ar`).

Run the daily job's demo on two sample plots, and its tests:

```bash
python3 job/run_daily.py --demo
python3 -m unittest discover -s job
```

Check the database rules (Row Level Security, the request and land functions) on a local Postgres with PostGIS in memory; nothing touches the real project:

```bash
npm run test:db
```

Outline the farms of Al Dhafra again from the newest images (about 10 minutes, 3,700 tile requests), and run the palm-counting and outline tests:

```bash
npm run farms
npm run test:sat
```

## Connect Supabase

1. Create a Supabase project.
2. Run the files in `supabase/migrations/` in order (SQL editor or `supabase db push`). Then run `supabase/zones/liwa-farms.sql`, the zone of 26 Liwa plots; the team adds more plots in the control panel.
3. In **Authentication → Sign In / Providers → Email**, keep sign-ups on. Either turn off **Confirm email**, or set up custom SMTP so confirmation emails reach every owner (the built-in email service only sends to the project's team).
4. Make the first super admin: after they create an account, insert their user id into `team_members` with the role `super_admin`. They add everyone else from the control panel.
5. Create the daily job's account the same way, with the role `job`.
6. In the GitHub repository, open **Settings → Secrets and variables → Actions** and add `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `JOB_EMAIL` and `JOB_PASSWORD`.

Never commit a real password or secret key: the repository is public.

## Deploy

The app runs on [Render](https://render.com) from `render.yaml`: in Render choose **New → Blueprint**, pick this repository, and give the two values it asks for, `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. It builds with `npm ci && npm run build` and starts with `npm start`. Then add the live address to Supabase under **Authentication → URL Configuration** (Site URL and Redirect URLs), so confirmation emails lead back to it. Any Node host works the same way, Vercel included; `npm run build` copies MapLibre's worker file into `public/` first.

## Data and credits

- Map imagery: [Sentinel-2 cloudless 2025](https://s2maps.eu) by EOX IT Services GmbH, CC BY-NC-SA 4.0 (contains modified Copernicus Sentinel data 2025).
- Close-up imagery: [Esri World Imagery](https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9) (Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community), shown with attribution and never stored. Its terms for apps outside ArcGIS are still to be confirmed; set the `NEXT_PUBLIC_CLOSEUP_*` variables to use another source.
- Farm outlines and live layers: contain modified Copernicus Sentinel data 2026, through Microsoft Planetary Computer.
- Satellite indices: Copernicus Sentinel-2 L2A, through Microsoft Planetary Computer.
- Weather and ET0: [Open-Meteo](https://open-meteo.com), CC BY 4.0.
- Crop coefficient: FAO Irrigation and Drainage Paper 56.

## Licence

MIT. See `LICENSE`.
