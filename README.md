# weather lines

a quiet, monochrome 10-day forecast in the spirit of the old lines.io weather view. each thin grey line is one run of an ensemble weather model; the black line is their average. where the grey lines bunch up the forecast is confident, where they fan out it isn't.

one static `index.html`, no build step, no api key. the browser pulls data straight from [open-meteo](https://open-meteo.com/). other apps can pull the same forecast as json or csv with [`forecast.js`](#for-other-apps).

## what it shows

- temperature (°f), precipitation (in/hr), wind (mph) and cloud cover (%), hourly for 10 days
- air quality right now: us aqi and its category next to the other readouts (hover it for pm2.5). it isn't a forecast. it refreshes with the forecast every 30 minutes and hides itself if there's no data
- night shading from that day's sunrise and sunset
- a dashed "now" line; hover or drag across a panel (or focus one and use ← →, shift for a day) to read any hour. it eases back to now when you leave
- a day/date/hi-lo strip that stays pinned while you scroll
- it opens on your current location when the browser will share it. if location is blocked (or you've turned that off) it opens on the place you last picked, and if you've never picked one, seattle
- the arrow button next to the theme button turns "start at my current location" on or off. it's remembered per device, and when it's on it checks every 30 minutes whether you've moved
- click the place name in the heading to change it: type a city, pick from the list (or use your current location). a city you pick is saved as your fallback place on that device. your gps position never overwrites it
- model picker in the status line: noaa gfs (31 runs), ecmwf (51), google weathernext 2 (64)
- theme button (next to the model name) cycles: match your device → light → dark. remembered per device

the clock and readouts update every minute and the forecast re-fetches every 30 minutes. on each update only the values that changed get a brief tint behind them. "pause updates" in the footer stops all of that until you resume.

## accessibility

aimed at wcag 2.2 aa, checked with axe-core (no violations, light and dark) and by keyboard:

- every control works from the keyboard with a visible focus ring; focused items are never hidden under the pinned day strip
- each chart is a slider over the hours. arrow keys step an hour, shift+arrow or page up/down a day, home/end jump to the ends, esc returns to now. screen readers hear the hour, the average and how far apart the runs are ("friday 3 pm: 47°, runs 44° to 51°")
- "show the forecast as a table" gives the same 10 days as a data table: high, low, spread of highs across runs, rain, max wind, cloud cover and daylight
- model menu and place search follow the aria menu-button and combobox patterns; model, place, theme and pause changes are announced
- text contrast is at least 4.9:1 in both themes, even mid-pulse; `prefers-contrast: more` darkens the runs and gridlines, `forced-colors` (windows high contrast) uses system colors, and `prefers-reduced-motion` drops the glide and the pulse
- auto-updates can be paused (2.2.2), and the layout reflows to 320px wide with no sideways scrolling

the thin grey runs are deliberately faint. the information they carry (how much the runs agree) is also in the slider readouts and the table, so the chart isn't the only way to get it.

## url options

| param | example | default |
|---|---|---|
| `lat`, `lon` | `?lat=53.35&lon=-6.26` (skips current location) | your current location, else last place you picked, else seattle |
| `name` | `&name=dublin` (a label only, used with `lat`/`lon`; it isn't looked up) | `custom location` with lat/lon |
| `model` | `gfs025`, `ecmwf_ifs025`, `google_weathernext2_ensemble` (anything else falls back to gfs) | `gfs025` |
| `theme` | `light`, `dark` | your last choice, else follows the device |

## for other apps

the page is a picture for people. other apps (a trip planner, a wardrobe picker) shouldn't scrape it: they can import `forecast.js`, which fetches the same ensemble data and hands back plain rows. it runs in any browser or node 18+, has no dependencies, needs no key, and github pages serves it cors-open, so it can be imported from any site.

```js
import { getForecast, toCSV } from 'https://particle.github.io/weather/forecast.js';

const f = await getForecast({ place: 'kyoto, japan', days: 10 });

// trip planner: days to line up museums
const wet = f.daily.filter((d) => d.precip_chance >= 0.6);

// wardrobe: dress for the feels-like low, plan for the warm end of the runs
const today = f.daily[0];
const coat = today.feels_low < 40 ? 'heavy' : today.feels_low < 55 ? 'light' : 'none';

toCSV(f.daily);  // same rows as csv text
```

machine-readable version of all of this: [`api.json`](https://particle.github.io/weather/api.json) (linked from the page as `rel="service-desc"`, and summarized for agents in [`llms.txt`](https://particle.github.io/weather/llms.txt)).

### getForecast options

| option | valid values | default |
|---|---|---|
| `lat`, `lon` | -90..90, -180..180 | (give these or `place`) |
| `place` | a place name, looked up with open-meteo geocoding (first match, so add a country for common names) | |
| `name` | any label | looked-up name, else `lat, lon` |
| `model` | `gfs025`, `ecmwf_ifs025`, `google_weathernext2_ensemble` (anything else throws) | `gfs025` |
| `days` | 1..10 | 10 |
| `units` | `us` (°f, in, mph), `metric` (°c, mm, cm snow, km/h) | `us` |
| `hourly` | `false` leaves out the hourly rows | `true` |
| `air` | `false` skips air quality | `true` |

### what comes back

`{ version, place: { name, lat, lon, timezone }, model: { key, label, runs }, units, generated, air, daily: [...], hourly: [...], view, attribution }`

each `daily` row (dates are local to the place):

| field | meaning |
|---|---|
| `date`, `weekday` | `2026-12-18`, `friday` |
| `high`, `low` | from the average of the runs, same as the page's table |
| `high_runs_min`, `high_runs_max` | spread of the runs' highs: narrow means a confident forecast |
| `feels_high`, `feels_low` | feels-like (wind chill / heat index) |
| `precip`, `snow` | day totals, average of the runs |
| `precip_chance` | 0..1, share of runs with at least 0.01 in (0.25 mm) that day |
| `precip_hours` | hours with measurable rain on the average line |
| `wind_max`, `gust_max` | highest hourly average |
| `cloud` | mean cloud cover, 0–100 |
| `sunrise`, `sunset` | local iso times |
| `hours` | hours of data in the day (today and the last day can be partial) |

each `hourly` row: `time, temp, temp_runs_min, temp_runs_max, feels, precip, precip_chance, snow, wind, gust, cloud`.

`air` is right-now only (`us_aqi`, `category`, `pm2_5`), or `null`. `view` is a link to this page for the same place and model. show `attribution` wherever the data appears.

`version` only changes if a field changes meaning or goes away. new fields can appear without a bump.

### without javascript

a client that can't run js (a shell script, a spreadsheet import) can call open-meteo directly. `api.json` lists the exact requests `forecast.js` makes, and open-meteo answers any of them as csv with `&format=csv`. the ensemble response has one column per run (`temperature_2m`, `temperature_2m_member01` …), so you average them yourself.

## hosting on github pages

1. create a repo (for example `weather`) and commit `index.html` and this readme to `main`
2. settings → pages → build and deployment → deploy from a branch → `main` / `(root)`
3. it'll be live at `https://particle.github.io/weather/` within a minute or two

## data and attribution

forecast data comes from the open-meteo ensemble api (`ensemble-api.open-meteo.com/v1/ensemble`), sunrise/sunset from their forecast api, place search from their geocoding api, and air quality from their air-quality api (`air-quality-api.open-meteo.com/v1/air-quality`, `domains=auto`). that api serves copernicus cams model data: the ~11 km european model in europe, the ~45 km global model everywhere else. it's modeled, not measured at a station, so treat it as "is today a bad air day", not street-level. open-meteo is free for non-commercial use, and its data is licensed cc by 4.0. the footer link covers the attribution.
