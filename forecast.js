// weather lines: forecast data for other apps
//
// the same open-meteo ensemble data the page draws, boiled down to plain rows.
// works in any browser and in node 18+ (needs global fetch). no dependencies, no api key.
//
//   import { getForecast, toCSV } from 'https://particle.github.io/weather/forecast.js';
//   const f = await getForecast({ place: 'dublin', days: 10 });
//   f.daily[0]  // { date: '2026-12-18', weekday: 'friday', high: 47, low: 39, precip_chance: 0.82, ... }
//   toCSV(f.daily)
//
// full field list and valid values: api.json (machine-readable) and the readme's "for other apps" section.

export const VERSION = '1';

export const MODELS = [
  { key: 'gfs025', label: 'noaa gfs', runs: 31 },
  { key: 'ecmwf_ifs025', label: 'ecmwf', runs: 51 },
  { key: 'google_weathernext2_ensemble', label: 'weathernext 2', runs: 64 }
];

export const UNITS = {
  us: { temp: '°f', precip: 'in', snow: 'in', wind: 'mph', cloud: '%' },
  metric: { temp: '°c', precip: 'mm', snow: 'cm', wind: 'km/h', cloud: '%' }
};

// a day (or hour) counts as "wet" in a run when it reaches this much precipitation
const WET = { us: { day: 0.01, hour: 0.004 }, metric: { day: 0.25, hour: 0.1 } };

const HOURLY = ['temperature_2m', 'apparent_temperature', 'precipitation', 'snowfall', 'wind_speed_10m', 'wind_gusts_10m', 'cloud_cover'];
const WD = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) {
    let why = 'http ' + r.status;
    try { const j = await r.json(); if (j && j.reason) why += ': ' + j.reason; } catch (e) { /* no body */ }
    throw new Error('weather lines: ' + why + ' (' + url.split('?')[0] + ')');
  }
  return r.json();
}

const finite = (a) => a.filter((x) => x !== null && Number.isFinite(x));
const mean = (a) => { const x = finite(a); return x.length ? x.reduce((s, v) => s + v, 0) / x.length : null; };
const max = (a) => { const x = finite(a); return x.length ? Math.max(...x) : null; };
const min = (a) => { const x = finite(a); return x.length ? Math.min(...x) : null; };
const sum = (a) => { const x = finite(a); return x.length ? x.reduce((s, v) => s + v, 0) : null; };
const r0 = (v) => v === null ? null : Math.round(v);
const r1 = (v) => v === null ? null : Math.round(v * 10) / 10;
const r2 = (v) => v === null ? null : Math.round(v * 100) / 100;

/** us epa aqi category */
export function aqiCategory(v) {
  if (!Number.isFinite(v)) return null;
  return v <= 50 ? 'good' : v <= 100 ? 'moderate' : v <= 150 ? 'unhealthy for sensitive groups'
    : v <= 200 ? 'unhealthy' : v <= 300 ? 'very unhealthy' : 'hazardous';
}

/** look a place name up with open-meteo geocoding; returns the best match or throws */
export async function geocode(name) {
  const u = 'https://geocoding-api.open-meteo.com/v1/search?' + new URLSearchParams({ name, count: '1', language: 'en', format: 'json' });
  const j = await getJSON(u);
  const p = j && j.results && j.results[0];
  if (!p) throw new Error('weather lines: no place found for "' + name + '"');
  return { lat: p.latitude, lon: p.longitude, name: [p.name, p.admin1, p.country_code].filter(Boolean).join(', ').toLowerCase() };
}

/**
 * get a forecast as rows.
 * @param {object} o
 * @param {number} [o.lat]       -90..90 (give lat+lon, or place)
 * @param {number} [o.lon]       -180..180
 * @param {string} [o.place]     a place name to look up, e.g. 'dublin' or 'kyoto, japan'
 * @param {string} [o.name]      label for the place (defaults to the looked-up name, or 'lat, lon')
 * @param {string} [o.model]     'gfs025' (default) | 'ecmwf_ifs025' | 'google_weathernext2_ensemble'
 * @param {number} [o.days]      1..10, default 10 (gfs reaches 16 but the page shows 10)
 * @param {string} [o.units]     'us' (default) | 'metric'
 * @param {boolean} [o.hourly]   include hourly rows, default true
 * @param {boolean} [o.air]      include current air quality, default true
 */
export async function getForecast(o = {}) {
  const units = o.units === 'metric' ? 'metric' : 'us';
  const model = MODELS.find((m) => m.key === (o.model || 'gfs025'));
  if (!model) throw new Error('weather lines: unknown model "' + o.model + '". use one of ' + MODELS.map((m) => m.key).join(', '));
  const days = Math.max(1, Math.min(10, Math.round(o.days || 10)));

  let lat = Number(o.lat), lon = Number(o.lon), name = o.name;
  if (!(Number.isFinite(lat) && Number.isFinite(lon))) {
    if (!o.place) throw new Error('weather lines: give lat and lon, or a place name');
    const p = await geocode(o.place);
    lat = p.lat; lon = p.lon; name = name || p.name;
  }
  if (lat < -90 || lat > 90 || lon < -180 || lon > 180) throw new Error('weather lines: lat must be -90..90 and lon -180..180');
  name = name || lat.toFixed(2) + ', ' + lon.toFixed(2);

  const ens = new URLSearchParams({
    latitude: lat, longitude: lon, models: model.key, hourly: HOURLY.join(','),
    timezone: 'auto', forecast_days: String(days)
  });
  if (units === 'us') { ens.set('temperature_unit', 'fahrenheit'); ens.set('wind_speed_unit', 'mph'); ens.set('precipitation_unit', 'inch'); }
  const sun = new URLSearchParams({ latitude: lat, longitude: lon, daily: 'sunrise,sunset', timezone: 'auto', forecast_days: String(days) });
  const aq = new URLSearchParams({ latitude: lat, longitude: lon, current: 'us_aqi,pm2_5', domains: 'auto', timezone: 'auto' });

  const [e, s, a] = await Promise.all([
    getJSON('https://ensemble-api.open-meteo.com/v1/ensemble?' + ens),
    getJSON('https://api.open-meteo.com/v1/forecast?' + sun).catch(() => null),
    o.air === false ? null : getJSON('https://air-quality-api.open-meteo.com/v1/air-quality?' + aq).catch(() => null)
  ]);

  const h = e && e.hourly;
  if (!h || !Array.isArray(h.time) || !h.time.length) throw new Error('weather lines: no hourly data in the response');
  const H = h.time.length;

  // control run is "<var>", the others "<var>_member01" … "<var>_memberNN"
  const runs = {}, avg = {};
  for (const v of HOURLY) {
    runs[v] = Object.keys(h).filter((k) => k === v || k.startsWith(v + '_member')).sort()
      .map((k) => h[k]).filter((arr) => Array.isArray(arr) && arr.some((x) => x !== null));
    avg[v] = Array.from({ length: H }, (_, i) => mean(runs[v].map((m) => m[i])));
  }
  const wet = WET[units];
  const share = (members, test) => { const ok = members.filter((x) => x !== null); return ok.length ? r2(ok.filter(test).length / ok.length) : null; };

  // hours are grouped by the local calendar date, so dst days come out right
  const byDay = new Map();
  h.time.forEach((t, i) => { const d = t.slice(0, 10); if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(i); });
  const sunOf = {};
  if (s && s.daily && s.daily.time) s.daily.time.forEach((d, k) => { sunOf[d] = { sunrise: s.daily.sunrise[k], sunset: s.daily.sunset[k] }; });

  const daily = [...byDay.entries()].map(([date, idx]) => {
    const pick = (arr) => idx.map((i) => arr[i]);
    const runHighs = finite(runs.temperature_2m.map((m) => max(pick(m))));
    const runRain = runs.precipitation.map((m) => sum(pick(m)));
    const dt = new Date(date + 'T12:00:00Z');
    return {
      date, weekday: WD[dt.getUTCDay()],
      high: r0(max(pick(avg.temperature_2m))),
      low: r0(min(pick(avg.temperature_2m))),
      high_runs_min: r0(min(runHighs)),
      high_runs_max: r0(max(runHighs)),
      feels_high: r0(max(pick(avg.apparent_temperature))),
      feels_low: r0(min(pick(avg.apparent_temperature))),
      precip: r2(sum(pick(avg.precipitation))),
      precip_chance: share(runRain, (x) => x >= wet.day),
      precip_hours: idx.filter((i) => (avg.precipitation[i] || 0) >= wet.hour).length,
      snow: r1(sum(pick(avg.snowfall))),
      wind_max: r0(max(pick(avg.wind_speed_10m))),
      gust_max: r0(max(pick(avg.wind_gusts_10m))),
      cloud: r0(mean(pick(avg.cloud_cover))),
      sunrise: (sunOf[date] || {}).sunrise || null,
      sunset: (sunOf[date] || {}).sunset || null,
      hours: idx.length
    };
  });

  const hourly = o.hourly === false ? undefined : h.time.map((time, i) => ({
    time,
    temp: r0(avg.temperature_2m[i]),
    temp_runs_min: r0(min(runs.temperature_2m.map((m) => m[i]))),
    temp_runs_max: r0(max(runs.temperature_2m.map((m) => m[i]))),
    feels: r0(avg.apparent_temperature[i]),
    precip: r2(avg.precipitation[i]),
    precip_chance: share(runs.precipitation.map((m) => m[i]), (x) => x >= wet.hour),
    snow: r1(avg.snowfall[i]),
    wind: r0(avg.wind_speed_10m[i]),
    gust: r0(avg.wind_gusts_10m[i]),
    cloud: r0(avg.cloud_cover[i])
  }));

  const c = a && a.current;
  const aqi = c && Number.isFinite(c.us_aqi) ? Math.round(c.us_aqi) : null;

  return {
    version: VERSION,
    place: { name, lat: r2(lat), lon: r2(lon), timezone: e.timezone || null, utc_offset_seconds: e.utc_offset_seconds || 0 },
    model: { key: model.key, label: model.label, runs: runs.temperature_2m.length },
    units: UNITS[units],
    generated: new Date().toISOString(),
    air: aqi === null ? null : { us_aqi: aqi, category: aqiCategory(aqi), pm2_5: Number.isFinite(c.pm2_5) ? r1(c.pm2_5) : null, time: c.time || null },
    daily,
    hourly,
    view: 'https://particle.github.io/weather/?' + new URLSearchParams({ lat: r2(lat), lon: r2(lon), name, model: model.key }),
    attribution: 'weather data by open-meteo.com (cc by 4.0), air quality from copernicus cams'
  };
}

/** turn rows (daily or hourly) into csv text with a header line */
export function toCSV(rows) {
  if (!rows || !rows.length) return '';
  const cols = Object.keys(rows[0]);
  const cell = (v) => v === null || v === undefined ? '' : /[",\n]/.test(String(v)) ? '"' + String(v).replace(/"/g, '""') + '"' : String(v);
  return [cols.join(','), ...rows.map((r) => cols.map((k) => cell(r[k])).join(','))].join('\n') + '\n';
}
