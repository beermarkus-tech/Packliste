import Alpine from 'alpinejs';
import { updateTripDetails } from '../data/trips.js';
import { searchPlaces, placeLabel } from '../lib/weather.js';

// One "Destination & dates" sheet for the whole app, rendered once in the app
// shell (see main.js) so any screen can open it — including Home right after
// creating a trip, while the router is already navigating to Prep.
const SEARCH_DEBOUNCE_MS = 350;

Alpine.store('tripDetails', {
  open: false,
  tripId: null,
  tripName: '',
  query: '',
  results: [],
  searching: false,
  searchError: '',
  destination: null,
  startDate: '',
  endDate: '',
  saving: false,
  _timer: null,
  _searchSeq: 0,

  openFor(trip) {
    this.tripId = trip.id;
    this.tripName = trip.name || '';
    this.destination = trip.destination || null;
    this.query = '';
    this.results = [];
    this.searchError = '';
    this.startDate = trip.startDate || '';
    this.endDate = trip.endDate || '';
    this.saving = false;
    this.open = true;
  },

  close() {
    this.open = false;
    clearTimeout(this._timer);
  },

  label(place) {
    return placeLabel(place);
  },

  onQueryInput() {
    clearTimeout(this._timer);
    this.searchError = '';
    if (this.query.trim().length < 2) {
      this.results = [];
      return;
    }
    this._timer = setTimeout(() => this.search(), SEARCH_DEBOUNCE_MS);
  },

  async search() {
    const seq = ++this._searchSeq;
    this.searching = true;
    try {
      const results = await searchPlaces(this.query);
      if (seq !== this._searchSeq) return; // a newer search superseded this one
      this.results = results;
      if (results.length === 0) this.searchError = 'No places found.';
    } catch {
      if (seq === this._searchSeq) this.searchError = 'Place search needs an internet connection.';
    } finally {
      if (seq === this._searchSeq) this.searching = false;
    }
  },

  pick(place) {
    this.destination = place;
    this.query = '';
    this.results = [];
  },

  clearDestination() {
    this.destination = null;
  },

  onStartChange() {
    if (this.startDate && (!this.endDate || this.endDate < this.startDate)) {
      this.endDate = this.startDate;
    }
  },

  get dateError() {
    return this.startDate && this.endDate && this.endDate < this.startDate
      ? 'End date is before the start date.'
      : '';
  },

  async save() {
    if (this.dateError || !this.tripId) return;
    this.saving = true;
    try {
      // plain copy — this.destination is an Alpine reactive proxy
      const d = this.destination;
      await updateTripDetails(this.tripId, {
        destination: d
          ? { name: d.name, region: d.region || '', country: d.country || '', lat: d.lat, lon: d.lon }
          : null,
        startDate: this.startDate || null,
        endDate: this.endDate || null,
      });
      this.close();
    } catch (err) {
      alert(`Couldn't save: ${err.message}`);
    } finally {
      this.saving = false;
    }
  },
});

export function tripDetailsModalHtml() {
  return `
    <div class="modal-overlay" x-data x-show="$store.tripDetails.open" x-cloak @click.self="$store.tripDetails.close()">
      <div class="modal-sheet trip-details-sheet" x-show="$store.tripDetails.open">
        <h3>Destination &amp; dates</h3>
        <p class="card-sub" x-text="$store.tripDetails.tripName"></p>

        <label class="field-label">Destination</label>
        <div class="destination-picked" x-show="$store.tripDetails.destination">
          <span>📍 <span x-text="$store.tripDetails.label($store.tripDetails.destination)"></span></span>
          <button type="button" class="link-btn" @click="$store.tripDetails.clearDestination()">Change</button>
        </div>
        <div x-show="!$store.tripDetails.destination">
          <input type="search" class="text-input" placeholder="Search a city or place"
                 x-model="$store.tripDetails.query" @input="$store.tripDetails.onQueryInput()"
                 autocomplete="off" />
          <p class="card-sub" x-show="$store.tripDetails.searching">Searching…</p>
          <p class="card-sub" x-show="$store.tripDetails.searchError" x-text="$store.tripDetails.searchError"></p>
          <div class="place-results" x-show="$store.tripDetails.results.length > 0">
            <template x-for="place in $store.tripDetails.results" :key="place.lat + ',' + place.lon">
              <button type="button" @click="$store.tripDetails.pick(place)">
                <span x-text="place.name"></span>
                <span class="card-sub" x-text="[place.region, place.country].filter(Boolean).join(', ')"></span>
              </button>
            </template>
          </div>
        </div>

        <div class="date-fields">
          <div>
            <label class="field-label" for="trip-start-date">From</label>
            <input id="trip-start-date" type="date" class="text-input"
                   x-model="$store.tripDetails.startDate" @change="$store.tripDetails.onStartChange()" />
          </div>
          <div>
            <label class="field-label" for="trip-end-date">To</label>
            <input id="trip-end-date" type="date" class="text-input"
                   x-model="$store.tripDetails.endDate" :min="$store.tripDetails.startDate" />
          </div>
        </div>
        <p class="field-error" x-show="$store.tripDetails.dateError" x-text="$store.tripDetails.dateError"></p>

        <button class="btn-primary" @click="$store.tripDetails.save()"
                :disabled="$store.tripDetails.saving || !!$store.tripDetails.dateError">Save</button>
        <button class="btn-secondary" @click="$store.tripDetails.close()">Cancel</button>
      </div>
    </div>
  `;
}
