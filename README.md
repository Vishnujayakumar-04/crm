# Portfolio CRM — your money, month by month

A private, single-user tracker. Set what you have for the month (say ₹10,000), log or import what
you spend, and always see what is left and how much you can spend per day. Investments, savings,
FDs and PPF sit alongside, so net worth is in the same place.

One Firebase account, three apps that stay in sync:

| App | Folder | Stack |
|---|---|---|
| Web + installable PWA | `frontend/` | React 18, Vite 6, Tailwind, Recharts (charts load only on Insights) |
| Windows desktop | `electron/` (wraps `frontend/dist`) | Electron |
| Android / iOS | `mobile/` | Expo SDK 58 (React Native 0.88), same screens as the web app |

Data lives in Cloud Firestore at `users/{uid}` (field `portfolio`), protected by `firestore.rules`
so each account can only read and write its own document.

---

## What it does

**Home** — this month's budget: money left, a strip showing where it went (top four categories,
the rest folded into "Everything else"), a "Today" marker for even pace, per-day allowance for the
rest of the month, category limits, recent transactions, net worth, FDs maturing soon.

**Money** — every transaction by day, month by month. Search, filter by type and category,
download a month as CSV, and the Budget view with per-category limits.

**Import a bank statement** — Money → Import (or Home → Import statement). Accepts:

| Format | Notes |
|---|---|
| CSV / TXT | comma, semicolon, tab or pipe separated |
| Excel `.xlsx` | read in the browser, no upload anywhere |
| "Excel" `.xls` downloads from net banking | most banks send HTML or tab-separated text with an `.xls` name; both work |
| Old binary Excel 97–2003 `.xls` | not supported — open it and *Save as* `.xlsx` or CSV |
| PDF | not supported — download the Excel/CSV version from net banking |

Columns are found automatically (SBI, HDFC, ICICI, Axis, Kotak and most cards: separate
debit/credit columns, a single signed amount, or a Dr/Cr column). Each row gets a category
from merchant keywords and from how you categorised the same merchant before. Rows already
imported, and rows matching something you typed in by hand on the same day for the same
amount, start unticked so nothing is counted twice. Category **Transfers** (moving money between
your own accounts) is never counted as spending or income.

> Live bank connection is not possible for a personal app: India's Account Aggregator network
> only serves RBI-registered institutions (FIUs), and reading bank SMS is blocked by Play Store
> policy. Statement import is the practical substitute.

**Insights** — six months of income vs spending (with a table view), average monthly spend,
share of income kept, where the money went by category with month-on-month change, top places,
and net worth over time (a snapshot is recorded automatically once a day).

**Wealth** — net worth, investments with gain/loss, savings/FD/PPF with maturity estimates,
asset mix.

**Profile** — light / dark / same-as-device theme, sync status and cloud space used, export and
restore a JSON backup, delete all records, change password, sign out.

The phone app has the same five screens, the same sheets (add/edit transaction, budget and
limits, statement import, investment, savings, profile), backup and restore, and light/dark/
same-as-phone themes. Statement files are read on the phone itself; nothing is uploaded.

---

## Quick start

```bash
# web app (http://localhost:5173)
cd frontend && npm install && cd ..
npm run dev
```

Firebase config: the web app has the project's config built in. To point it at a different
Firebase project, copy `frontend/.env.example` to `frontend/.env.local` and fill it in.
(Firebase web config values are public identifiers, not secrets; security comes from `firestore.rules`.)

## Tests

```bash
npm test                 # unit tests (sync engine, budgets, statement parser) + shared-module check
```

End-to-end tests drive the real app in Chrome at phone and desktop sizes against the local
Firebase emulators (a throwaway `demo-crm` project — real data is never touched). They cover
sign-up, the ₹10,000 budget flow, category limits and overspend, statement import with duplicate
skipping, every screen, backup/restore, two devices syncing live, and offline → online.

Needs Java 11+ and the Firebase CLI (`npm i -g firebase-tools`). `frontend/.env.e2e` must exist with:

```
VITE_USE_EMULATORS=true
VITE_FIREBASE_API_KEY=demo-api-key
VITE_FIREBASE_AUTH_DOMAIN=demo-crm.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=demo-crm
VITE_FIREBASE_STORAGE_BUCKET=demo-crm.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=000000000000
VITE_FIREBASE_APP_ID=1:000000000000:web:demo
```

```bash
firebase emulators:start --only auth,firestore --project demo-crm   # terminal 1 (repo root)
cd frontend && npx playwright install chrome  # once, if Chrome is not installed
cd frontend && npm run e2e                    # terminal 2: website tests (starts the e2e dev server itself)
cd frontend && npm run screenshots            # optional, with `npm run dev:e2e` running: every screen, light + dark
```

The phone app is tested the same way, in a phone-sized browser through react-native-web
(`mobile/.env.e2e` points it at the emulators). One of these tests opens the website and the
phone app on the same account and checks that each sees the other's changes live.

`mobile/.env.e2e` must exist with:

```
EXPO_PUBLIC_USE_EMULATORS=true
EXPO_PUBLIC_FIREBASE_API_KEY=demo-api-key
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-crm.firebaseapp.com
EXPO_PUBLIC_FIREBASE_PROJECT_ID=demo-crm
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-crm.appspot.com
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=000000000000
EXPO_PUBLIC_FIREBASE_APP_ID=1:000000000000:web:demo
```

```bash
cd mobile && npm run build:web:e2e            # build the phone app for the browser, wired to the emulators
cd frontend && npm run e2e:mobile             # phone-app tests (serves mobile/dist-e2e and the website itself)
```

## Desktop (Windows)

```bash
npm install                        # electron + electron-builder
node node_modules/electron/install.js   # once: downloads the Electron binary (npm blocks install scripts)
npm run build && npm run electron:start  # run the desktop app on the production build
npm run electron:dev               # loads the Vite dev server (run `npm run dev` first)
npm run build:win                  # NSIS installer in dist-electron/
npm run build:portable             # single portable .exe
```

If `build:win` stops with "Cannot create symbolic link: A required privilege is not held",
turn on Windows Developer Mode (Settings → System → For developers) or run the terminal as
administrator once; electron-builder caches what it unpacked and later builds work normally.

## Mobile

See [mobile/README.md](mobile/README.md). Short version:

```bash
cd mobile
npm install
npx expo start                                   # dev, scan QR with Expo Go (SDK 58)
npx eas-cli init                                 # first time: links an EAS project id
npx eas-cli build -p android --profile preview   # installable APK
```

---

## How sync works (important)

All apps share one data model and merge logic: `frontend/src/utils/portfolioSync.js`
(an identical copy lives in `mobile/src/utils/` — `npm run check:shared` verifies they match).
Budget maths (`computeMonthPlan`) lives there too, so web and phone always show the same numbers.

- Every record has `createdAt` / `updatedAt`. Deleting a record leaves a tombstone in `portfolio.deleted`
  (that is also how Undo works: re-adding the record clears the tombstone).
- Budgets are one record per month (`budget-YYYY-MM`); a month without its own budget uses the
  most recent earlier one.
- Edits are saved on the device first (localStorage / AsyncStorage), so the app works offline.
- Changes are pushed with a Firestore **transaction** that merges record-by-record with the latest
  cloud copy: the newer edit wins, deletes propagate, and a stale or empty device can never wipe
  newer data.
- A live listener pulls changes made on your other devices.
- Signing out pushes pending changes, then removes this device's cached copy.

The whole portfolio is one Firestore document (1 MB limit). Profile shows how much is used and
warns at ~900 KB; a large profile photo or many years of imported statements are the usual causes.

## Firestore rules

Deploy `firestore.rules` from the Firebase console (Firestore → Rules) or with the Firebase CLI:

```bash
firebase deploy --only firestore:rules
```

## Project layout

```
frontend/              web app (also the source for the desktop app)
  src/App.jsx            app shell, sync engine, routing, data actions
  src/screens/           Home, Money, Insights, Wealth, Profile
  src/sheets/            add/edit transaction, budget, statement import, investment, savings, profile
  src/ui/                design-system pieces (buttons, sheets, money strip, formatting, categories)
  src/components/        sign-in / sign-up pages
  src/utils/             portfolioSync.js (shared), statementImport.js, spreadsheetReader.js, storage.js
  e2e/                   Playwright tests + screenshot tour
electron/              desktop wrapper (main.cjs, preload.cjs)
mobile/                Expo app: App.js (sync engine, navigation, data actions), src/screens,
                         src/sheets, src/ui (theme, kit, money strip, charts), src/utils (shared copies)
frontend/e2e-mobile/   Playwright tests for the phone app (run through react-native-web)
firestore.rules        per-user security rules
firebase.json          emulator config for the end-to-end tests
```
