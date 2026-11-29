// Weather for a trip's destination, via Open-Meteo (free, no API key, CORS
// enabled — fits this app's no-backend setup).
//
// - Days within the ~16-day forecast window get the real forecast.
// - Days further out get "typical" weather: the same calendar days averaged
//   over the last three years from the historical archive.
// - Results are cached in localStorage, so the strip still shows the last
//   known forecast when offline (flagged as stale).

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search';
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';

const CACHE_PREFIX = 'packliste-main:weather:';
const UNIT_KEY = 'packliste-main:tempUnit';
const FORECAST_TTL_MS = 3 * 60 * 60 * 1000; // 3 h
const TYPICAL_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const FORECAST_HORIZON_DAYS = 15; // today + 15 = 16 forecast days
const TYPICAL_YEARS = 3;
const MAX_TRIP_DAYS = 31;
const NO_DATES_DAYS = 7; // a trip without dates shows the coming week

// --- Units -----------------------------------------------------------------

export function getTempUnit() {
  try {
    return localStorage.getItem(UNIT_KEY) === 'F' ? 'F' : 'C';
  } catch {
    return 'C';
  }
}

export function setTempUnit(unit) {
  try {
    localStorage.setItem(UNIT_KEY, unit === 'F' ? 'F' : 'C');
  } catch {
    // ignore — falls back to °C next load
  }
}

// --- Dates (all as local 'YYYY-MM-DD' strings) -----------------------------

export function todayIso() {
  return toIso(new Date());
}

function toIso(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseIso(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(iso, n) {
  const date = parseIso(iso);
  date.setDate(date.getDate() + n);
  return toIso(date);
}

function shiftYears(iso, n) {
  const [y, m, d] = iso.split('-');
  // Feb 29 → Feb 28 in non-leap years
  if (m === '02' && d === '29') return `${Number(y) + n}-02-28`;
  return `${Number(y) + n}-${m}-${d}`;
}

function daysBetween(fromIso, toIsoStr) {
  return Math.round((parseIso(toIsoStr) - parseIso(fromIso)) / 86400000);
}

function dateRange(startIso, endIso) {
  const out = [];
  for (let d = startIso; d <= endIso; d = addDays(d, 1)) out.push(d);
  return out;
}

const DATE_LOCALE = 'en-GB';

export function formatDay(iso) {
  return parseIso(iso).toLocaleDateString(DATE_LOCALE, { weekday: 'short', day: 'numeric', month: 'short' });
}

export function formatWeekday(iso) {
  return parseIso(iso).toLocaleDateString(DATE_LOCALE, { weekday: 'short' });
}

// "12–16 Dec", "28 Dec – 3 Jan", "12 Dec"
export function formatDateRange(startIso, endIso) {
  if (!startIso) return '';
  const start = parseIso(startIso);
  if (!endIso || endIso === startIso) {
    return start.toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'short' });
  }
  const end = parseIso(endIso);
  const sameYear = start.getFullYear() === end.getFullYear();
  if (sameYear && start.getMonth() === end.getMonth()) {
    return `${start.getDate()}–${end.toLocaleDateString(DATE_LOCALE, { day: 'numeric', month: 'short' })}`;
  }
  const opts = { day: 'numeric', month: 'short' };
  return `${start.toLocaleDateString(DATE_LOCALE, opts)} – ${end.toLocaleDateString(DATE_LOCALE, opts)}`;
}

export function formatUpdated(ts) {
  const mins = Math.round((Date.now() - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} h ago`;
  return `${Math.round(hours / 24)} days ago`;
}

// --- Weather codes (WMO) ---------------------------------------------------

export function weatherIcon(code) {
  if (code == null) return '·';
  if (code === 0) return '☀️';
  if (code === 1) return '🌤️';
  if (code === 2) return '⛅';
  if (code === 3) return '☁️';
  if (code === 45 || code === 48) return '🌫️';
  if (code >= 51 && code <= 57) return '🌦️';
  if (code >= 61 && code <= 67) return '🌧️';
  if (code >= 71 && code <= 77) return '🌨️';
  if (code >= 80 && code <= 82) return '🌦️';
  if (code >= 85 && code <= 86) return '🌨️';
  if (code >= 95) return '⛈️';
  return '☁️';
}

export function weatherLabel(code) {
  if (code == null) return '';
  if (code === 0) return 'Clear';
  if (code === 1) return 'Mostly clear';
  if (code === 2) return 'Partly cloudy';
  if (code === 3) return 'Overcast';
  if (code === 45 || code === 48) return 'Fog';
  if (code >= 51 && code <= 57) return 'Drizzle';
  if (code >= 61 && code <= 67) return 'Rain';
  if (code >= 71 && code <= 77) return 'Snow';
  if (code >= 80 && code <= 82) return 'Showers';
  if (code >= 85 && code <= 86) return 'Snow showers';
  if (code >= 95) return 'Thunderstorm';
  return '';
}

// --- Geocoding --------------------------------------------------------------

export async function searchPlaces(query) {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `${GEOCODE_URL}?name=${encodeURIComponent(q)}&count=6&language=en&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Place search failed (${res.status})`);
  const json = await res.json();
  return (json.results || []).map((r) => ({
    name: r.name,
    region: r.admin1 || '',
    country: r.country || '',
    lat: r.latitude,
    lon: r.longitude,
  }));
}

export function placeLabel(place) {
  if (!place) return '';
  return [place.name, place.region, place.country].filter(Boolean).join(', ');
}

// --- Fetching ---------------------------------------------------------------

function cacheGet(key) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function cacheSet(key, value) {
  try {
    localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value));
  } catch {
    // quota/private mode — cache is only an optimization
  }
}

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Weather request failed (${res.status})`);
  return res.json();
}

function unitParam(unit) {
  return unit === 'F' ? '&temperature_unit=fahrenheit&wind_speed_unit=mph' : '';
}

async function fetchForecast(lat, lon, start, end, unit) {
  const url =
    `${FORECAST_URL}?latitude=${lat}&longitude=${lon}` +
    '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max' +
    `&timezone=auto&start_date=${start}&end_date=${end}${unitParam(unit)}`;
  const json = await getJson(url);
  const d = json.daily || {};
  return (d.time || []).map((date, i) => ({
    date,
    source: 'forecast',
    code: d.weather_code?.[i] ?? null,
    max: d.temperature_2m_max?.[i] ?? null,
    min: d.temperature_2m_min?.[i] ?? null,
    rainChance: d.precipitation_probability_max?.[i] ?? null,
    wind: d.wind_speed_10m_max?.[i] ?? null,
  }));
}

function mostCommonCode(codes) {
  const counts = new Map();
  codes.forEach((c) => counts.set(c, (counts.get(c) || 0) + 1));
  // ties go to the higher (= worse) code — better to over-pack than under-pack
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? null;
}

function avg(values) {
  const nums = values.filter((v) => v != null);
  return nums.length ? nums.reduce((s, v) => s + v, 0) / nums.length : null;
}

// Same calendar days over the last TYPICAL_YEARS years, averaged per day.
async function fetchTypical(lat, lon, start, end, unit) {
  const yearsBack = Array.from({ length: TYPICAL_YEARS }, (_, i) => i + 1);
  // the target year itself might be next year, so shift relative to it
  const results = await Promise.all(
    yearsBack.map((n) => {
      const s = shiftYears(start, -n);
      const e = shiftYears(end, -n);
      const url =
        `${ARCHIVE_URL}?latitude=${lat}&longitude=${lon}` +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max' +
        `&timezone=auto&start_date=${s}&end_date=${e}${unitParam(unit)}`;
      return getJson(url).catch(() => null);
    })
  );
  const years = results.filter(Boolean).map((json) => json.daily || {});
  if (years.length === 0) throw new Error('No historical data');

  return dateRange(start, end).map((date, i) => {
    const pick = (field) => years.map((d) => d[field]?.[i] ?? null);
    const precip = pick('precipitation_sum').filter((v) => v != null);
    return {
      date,
      source: 'typical',
      code: mostCommonCode(pick('weather_code').filter((v) => v != null)),
      max: avg(pick('temperature_2m_max')),
      min: avg(pick('temperature_2m_min')),
      // share of past years with ≥1 mm on that day — a rough "chance of rain"
      rainChance: precip.length ? Math.round((precip.filter((v) => v >= 1).length / precip.length) * 100) : null,
      wind: avg(pick('wind_speed_10m_max')),
    };
  });
}

// Which days to show for a trip, and which of them can use the forecast.
export function tripWindow(trip, today = todayIso()) {
  let start = trip.startDate || null;
  let end = trip.endDate || trip.startDate || null;
  let hasDates = !!start;
  if (!hasDates) {
    start = today;
    end = addDays(today, NO_DATES_DAYS - 1);
  }
  if (end < start) end = start;
  if (daysBetween(start, end) > MAX_TRIP_DAYS - 1) end = addDays(start, MAX_TRIP_DAYS - 1);
  return { start, end, hasDates, isPast: end < today };
}

const inFlight = new Map();

// Returns { days, fetchedAt, stale, hasTypical, hasForecast, isPast } or null
// (no destination). Throws only when there's neither network nor cache.
export async function getTripWeather(trip, { unit = getTempUnit(), force = false } = {}) {
  const dest = trip?.destination;
  if (!dest || dest.lat == null || dest.lon == null) return null;

  const today = todayIso();
  const { start, end, isPast } = tripWindow(trip, today);
  if (isPast) return { days: [], fetchedAt: Date.now(), stale: false, hasTypical: false, hasForecast: false, isPast };

  const lat = Number(dest.lat).toFixed(3);
  const lon = Number(dest.lon).toFixed(3);
  const key = `${lat},${lon}:${start}:${end}:${unit}:${today}`;

  const cached = cacheGet(key);
  if (cached && !force) {
    const ttl = cached.hasForecast ? FORECAST_TTL_MS : TYPICAL_TTL_MS;
    if (Date.now() - cached.fetchedAt < ttl) return { ...cached, stale: false };
  }

  if (inFlight.has(key)) return inFlight.get(key);

  const job = (async () => {
    try {
      const horizon = addDays(today, FORECAST_HORIZON_DAYS);
      const fcStart = start < today ? today : start;
      const fcEnd = end > horizon ? horizon : end;
      const parts = [];
      if (fcStart <= fcEnd) parts.push(fetchForecast(lat, lon, fcStart, fcEnd, unit));
      if (end > horizon) {
        const tStart = start > horizon ? start : addDays(horizon, 1);
        parts.push(fetchTypical(lat, lon, tStart, end, unit));
      }
      const days = (await Promise.all(parts)).flat().filter((d) => d.date >= start && d.date <= end);
      const result = {
        days,
        fetchedAt: Date.now(),
        hasForecast: days.some((d) => d.source === 'forecast'),
        hasTypical: days.some((d) => d.source === 'typical'),
        isPast: false,
      };
      cacheSet(key, result);
      return { ...result, stale: false };
    } catch (err) {
      // Offline or API down: fall back to the most recent cached result for
      // this place/range (from any earlier day), however old.
      const fallback = cached || findAnyCached(`${lat},${lon}:${start}:${end}:${unit}:`);
      if (fallback) return { ...fallback, stale: true };
      throw err;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, job);
  return job;
}

function findAnyCached(prefix) {
  try {
    let best = null;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(CACHE_PREFIX + prefix)) continue;
      const v = JSON.parse(localStorage.getItem(k));
      if (!best || v.fetchedAt > best.fetchedAt) best = v;
    }
    return best;
  } catch {
    return null;
  }
}

// Old cache entries (keyed by date) pile up — drop anything older than the
// typical TTL. Called once at startup.
export function pruneWeatherCache() {
  try {
    const drop = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k?.startsWith(CACHE_PREFIX)) continue;
      const v = JSON.parse(localStorage.getItem(k));
      if (!v?.fetchedAt || Date.now() - v.fetchedAt > TYPICAL_TTL_MS) drop.push(k);
    }
    drop.forEach((k) => localStorage.removeItem(k));
  } catch {
    // ignore
  }
}

// One-line summary for a Home card: dominant icon + overall min–max.
export function summarize(weather) {
  if (!weather || weather.days.length === 0) return null;
  const codes = weather.days.map((d) => d.code).filter((c) => c != null);
  const mins = weather.days.map((d) => d.min).filter((v) => v != null);
  const maxs = weather.days.map((d) => d.max).filter((v) => v != null);
  if (!mins.length || !maxs.length) return null;
  return {
    icon: weatherIcon(mostCommonCode(codes)),
    min: Math.round(Math.min(...mins)),
    max: Math.round(Math.max(...maxs)),
    typical: !weather.hasForecast,
  };
}

export function roundTemp(v) {
  return v == null ? '–' : `${Math.round(v)}°`;
}
