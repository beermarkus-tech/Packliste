import Alpine from 'alpinejs';
import {
  getTripWeather,
  tripWindow,
  weatherIcon,
  weatherLabel,
  formatDateRange,
  formatDay,
  formatWeekday,
  formatUpdated,
  roundTemp,
  getTempUnit,
} from '../lib/weather.js';

// Compact one-row weather strip for the open trip, shown at the top of Prep
// and Checklist. Tapping it opens a sheet with the per-day details.
//
// Usage inside a screen whose x-data exposes `itemDoc` (the trip document):
//   ${weatherStripHtml()}
Alpine.data('weatherStrip', () => ({
  weather: null,
  loading: false,
  error: '',
  detailsOpen: false,
  _key: null,

  // Called via x-effect whenever the parent's itemDoc changes; only refetches
  // when the destination or dates actually changed (not on every checkbox tick).
  sync(trip) {
    if (!trip) return;
    const d = trip.destination;
    const key = d ? `${d.lat},${d.lon}:${trip.startDate}:${trip.endDate}:${getTempUnit()}` : null;
    if (key === this._key) return;
    this._key = key;
    this.weather = null;
    this.error = '';
    if (key) this.load(trip);
  },

  async load(trip, { force = false } = {}) {
    const key = this._key;
    this.loading = true;
    this.error = '';
    try {
      const result = await getTripWeather(trip, { force });
      if (key === this._key) this.weather = result;
    } catch {
      if (key === this._key) this.error = 'Weather unavailable offline';
    } finally {
      if (key === this._key) this.loading = false;
    }
  },

  refresh(trip) {
    this.load(trip, { force: true });
  },

  hasDestination(trip) {
    return !!trip?.destination;
  },

  placeName(trip) {
    return trip?.destination?.name || '';
  },

  dateLabel(trip) {
    if (!trip?.startDate) return 'No dates · next 7 days';
    return formatDateRange(trip.startDate, trip.endDate);
  },

  isPast(trip) {
    return !!trip?.startDate && tripWindow(trip).isPast;
  },

  get days() {
    return this.weather?.days || [];
  },

  editDetails(trip) {
    this.detailsOpen = false;
    Alpine.store('tripDetails').openFor(trip);
  },

  icon: weatherIcon,
  label: weatherLabel,
  temp: roundTemp,
  day: formatDay,
  weekday: formatWeekday,

  windUnit() {
    return getTempUnit() === 'F' ? 'mph' : 'km/h';
  },

  updatedLabel() {
    if (!this.weather) return '';
    const base = `Updated ${formatUpdated(this.weather.fetchedAt)}`;
    return this.weather.stale ? `${base} · offline` : base;
  },
}));

export function weatherStripHtml() {
  return `
    <div class="weather-strip-wrap" x-data="weatherStrip" x-effect="sync(itemDoc)" x-show="itemDoc">
      <button type="button" class="weather-strip weather-strip-empty"
              x-show="!hasDestination(itemDoc)" @click="editDetails(itemDoc)">
        📍 Add destination &amp; dates for weather
      </button>

      <button type="button" class="weather-strip" x-show="hasDestination(itemDoc)" @click="detailsOpen = true">
        <span class="weather-strip-place">
          <span class="weather-strip-name" x-text="'📍 ' + placeName(itemDoc)"></span>
          <span class="card-sub" x-text="dateLabel(itemDoc)"></span>
        </span>
        <span class="weather-strip-days">
          <span class="card-sub" x-show="loading && !weather">Loading…</span>
          <span class="card-sub" x-show="error && !weather" x-text="error"></span>
          <span class="card-sub" x-show="weather?.isPast">Trip is over</span>
          <span class="weather-tag" x-show="weather?.hasTypical && !weather?.hasForecast">Typical</span>
          <template x-for="d in days" :key="d.date">
            <span class="weather-day" :class="d.source === 'typical' ? 'weather-day-typical' : ''">
              <span class="weather-day-icon" x-text="icon(d.code)"></span>
              <span class="weather-day-temp" x-text="temp(d.max)"></span>
            </span>
          </template>
        </span>
      </button>

      <div class="modal-overlay" x-show="detailsOpen" x-cloak @click.self="detailsOpen = false">
        <div class="modal-sheet weather-sheet" x-show="detailsOpen">
          <h3 x-text="'📍 ' + placeName(itemDoc)"></h3>
          <p class="card-sub">
            <span x-text="dateLabel(itemDoc)"></span>
            <span x-show="weather" x-text="' · ' + updatedLabel()"></span>
          </p>
          <p class="card-sub" x-show="weather?.hasTypical">
            “Typical” days are beyond the 16-day forecast — they show the average of the same days over the last 3 years.
          </p>
          <p class="card-sub" x-show="error && !weather" x-text="error"></p>
          <p class="card-sub" x-show="weather?.isPast">This trip's dates are in the past.</p>

          <ul class="weather-day-list">
            <template x-for="d in days" :key="d.date">
              <li class="weather-day-row">
                <span class="weather-day-date">
                  <span x-text="day(d.date)"></span>
                  <span class="weather-tag" x-show="d.source === 'typical'">Typical</span>
                </span>
                <span class="weather-day-icon" x-text="icon(d.code)" :title="label(d.code)"></span>
                <span class="weather-day-range">
                  <strong x-text="temp(d.max)"></strong>
                  <span class="card-sub" x-text="temp(d.min)"></span>
                </span>
                <span class="weather-day-meta card-sub">
                  <span x-show="d.rainChance != null" x-text="'💧 ' + d.rainChance + '%'"></span>
                  <span x-show="d.wind != null" x-text="'💨 ' + Math.round(d.wind) + ' ' + windUnit()"></span>
                </span>
              </li>
            </template>
          </ul>

          <button @click="refresh(itemDoc)" :disabled="loading" x-text="loading ? 'Refreshing…' : '↻ Refresh'"></button>
          <button @click="editDetails(itemDoc)">Edit destination &amp; dates</button>
          <button class="btn-secondary" @click="detailsOpen = false">Close</button>
        </div>
      </div>
    </div>
  `;
}
