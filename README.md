# Packliste

Personal PWA for trip packing prep and checklists. Replaces a Google Sheet workflow — see the spec in this repo's history/PR description for full details.

## Stack

- Vite + vanilla JavaScript (no framework, no TypeScript)
- Alpine.js for declarative UI binding
- Firebase Firestore (client SDK, offline persistence) + Firebase Auth (single fixed account)
- Deployed to GitHub Pages via GitHub Actions

## Project structure

```
src/
  lib/      shared helpers (firebase client, router, formatting, etc.)
  screens/  one module per screen (Home, Prep, Checklist, Settings)
  data/     seed data and data-access helpers
```

## Development

```
npm install
npm run dev       # local dev server
npm run build     # production build to dist/
npm run preview   # preview the production build locally
```

## Deployment

Pushes build and publish automatically to GitHub Pages via `.github/workflows/deploy.yml`. The app is served from the `/Packliste/` subpath and is installable (manifest + service worker via `vite-plugin-pwa`).

**One-time setup required in the repo settings** (GitHub won't let a workflow enable this on its own): Settings → Pages → Build and deployment → Source: **GitHub Actions**. Once that's set, the next push triggers a deploy and the Pages URL appears on that same Settings → Pages screen.

The workflow currently also deploys on push to the `claude/pwa-development-plan-xvo855` dev branch (in addition to `main`) so the app is installable during development before the first merge — remove that branch from the trigger once merged.

## Weather

Trips can have a destination and start/end dates (long-press a trip on Home → *Destination & dates*, or tap the strip at the top of Prep/Checklist). Weather comes from [Open-Meteo](https://open-meteo.com) — free, no API key, called directly from the browser (`src/lib/weather.js`):

- days within the 16-day forecast window use the forecast;
- days further out show "typical" weather: the same calendar days averaged over the last three years (historical archive);
- results are cached in localStorage (3 h for forecasts, 7 days for typical), and the last result is shown, marked offline, when there's no connection.

°C/°F is a per-device setting in Settings.

## Firebase setup

This app reuses the existing **exercise-tracker** Firebase project, registered as its own Web app within that project, with its own Firestore database named `packliste` (kept separate from the project's default database). Config lives in `src/lib/firebase.js` — Firebase web config values aren't secret, so they're committed directly rather than injected at build time.

Auth is Google Sign-In (not email/password) restricted to one fixed Google account. The Firestore security rules enforcing that live in `firestore.rules` — paste that file's contents into Firebase console → Firestore Database → select the `packliste` database → Rules tab → Publish (there's no Firebase CLI wired up in this repo, so rule changes are deployed manually via the console for now).
