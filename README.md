# Portfolio CRM — Personal Wealth Manager

A private tracker for shares, mutual funds, savings, fixed deposits, expenses and income.
One Firebase account, three apps that stay in sync:

| App | Folder | Stack |
|---|---|---|
| Web + installable PWA | `frontend/` | React 18, Vite 6, Tailwind, Recharts |
| Windows desktop | `electron/` (wraps `frontend/dist`) | Electron |
| Android / iOS | `mobile/` | Expo (React Native) |

Data lives in Cloud Firestore at `users/{uid}` (field `portfolio`), protected by `firestore.rules`
so each account can only read and write its own document.

---

## Quick start

```bash
# web app (http://localhost:5173)
cd frontend && npm install && cd ..
npm run dev

# tests (sync engine + shared-module check)
npm test
```

Firebase config: the web app has the project's config built in. To point it at a different
Firebase project, copy `frontend/.env.example` to `frontend/.env.local` and fill it in.
(Firebase web config values are public identifiers, not secrets; security comes from `firestore.rules`.)

## Desktop (Windows)

```bash
npm install              # electron + electron-builder
npm run electron:dev     # loads the Vite dev server (run `npm run dev` first)
npm run build:win        # builds frontend/dist, then an NSIS installer in dist-electron/
npm run build:portable   # single portable .exe
```

## Mobile

See [mobile/README.md](mobile/README.md). Short version:

```bash
cd mobile
npm install
npx expo start                                   # dev, scan QR with Expo Go
npx eas-cli init                                 # first time: links an EAS project id
npx eas-cli build -p android --profile preview   # installable APK
```

---

## How sync works (important)

All apps share one data model and merge logic: `frontend/src/utils/portfolioSync.js`
(an identical copy lives in `mobile/src/utils/` — `npm run check:shared` verifies they match).

- Every record has `createdAt` / `updatedAt`. Deleting a record leaves a tombstone in `portfolio.deleted`.
- Edits are saved on the device first (localStorage / AsyncStorage), so the app works offline.
- Changes are pushed with a Firestore **transaction** that merges record-by-record with the latest
  cloud copy: the newer edit wins, deletes propagate, and a stale or empty device can never wipe
  newer data.
- A live listener pulls changes made on your other devices.
- Signing out pushes pending changes, then removes this device's cached copy.

The whole portfolio is one Firestore document (1 MB limit). The app warns at ~900 KB; a large
profile photo or many years of expenses are the usual causes.

## Firestore rules

Deploy `firestore.rules` from the Firebase console (Firestore → Rules) or with the Firebase CLI:

```bash
firebase deploy --only firestore:rules
```

## Backups

Profile → Export backup downloads a JSON file. Import validates every record and asks before
replacing data (the import then syncs to all devices).

## Project layout

```
frontend/           web app (also the source for the desktop app)
  src/App.jsx         app shell, sync engine, data handlers
  src/components/     tabs, modals, auth pages
  src/utils/          portfolioSync.js (shared), storage.js, firebase.js
electron/           desktop wrapper (main.cjs, preload.cjs)
mobile/             Expo app (App.js sync engine, src/screens, src/utils)
firestore.rules     per-user security rules
```
