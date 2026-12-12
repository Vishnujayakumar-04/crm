# Portfolio CRM: phone app

The Android / iOS version of Portfolio CRM, built with Expo SDK 58 (React Native 0.88). It signs in
to the same Firebase account as the website and desktop app and shows the same data, synced live.

## What is in it

- **Home**: this month's money left, the money strip with a "Today" pace marker, what you can
  spend per day, category limits, recent transactions, net worth, FDs maturing soon.
- **Money**: transactions by day, month by month. Search, filter by type and category, export
  a month as CSV, and the Budget view with per-category limits.
- **Insights**: six months of income vs spending (tap a month, or show it as a table), average
  spend, share of income kept, categories with month-on-month change, top places, net worth trend.
- **Wealth**: net worth, investments with gain/loss, savings/FD/PPF with maturity estimates, mix.
- **Profile**: light / dark / same as phone, sync status and cloud space used, export and
  restore a JSON backup, delete all records, change password, sign out.
- **Add button** in the middle of the bottom bar: add an expense or income in a few taps. Past
  descriptions are suggested and pick their category again.
- **Statement import**: CSV, `.xlsx` and the "Excel" `.xls` files most Indian banks send. The file
  is read on the phone; only the transactions you tick are saved. Already-imported rows start unticked.

Everything is saved on the phone first, so it works offline and syncs when the connection is back.
The Android back button closes an open sheet first, then returns to Home.

## Run it

```bash
cd mobile
npm install
npx expo start          # scan the QR code with Expo Go (SDK 58), or press a for an Android emulator
npm run web             # the same app in a browser
```

The Firebase project is built in (`src/firebaseConfig.js`). `EXPO_PUBLIC_FIREBASE_*` variables
override it; `.env.e2e` uses that to point the app at the local emulators for tests.

## Build an installable app

Build profiles are in `eas.json`: `preview` makes an APK to install directly, `production` makes
the AAB the Play Store needs. Version numbers are kept by EAS (`appVersionSource: remote`).

```bash
npx eas-cli login
npx eas-cli init                         # first time only: links an EAS project id into app.json
npm run build:android                    # APK (preview)
npm run build:aab                        # Play Store bundle (production)
```

Local build instead of EAS: `npx expo prebuild --platform android`, then
`cd android && ./gradlew assembleRelease`.

## Tests

The app's screens are tested in a phone-sized browser through react-native-web, against the
Firebase emulators. See "Tests" in the main [README](../README.md):

```bash
npm run build:web:e2e                     # in mobile/
cd ../frontend && npm run e2e:mobile      # 11 journeys, including web <-> phone live sync
```

## Layout

```
mobile/
  App.js                 theme, sync engine, navigation, all data actions, sheets, toasts
  index.js               entry point
  app.json               Expo config (icon, splash, Android package com.portfoliocrm.app)
  src/firebaseConfig.js  sign-in and the merge-safe Firestore push / live listener
  src/screens/           Auth, Home, Money, Insights, Wealth, Profile
  src/sheets/            Transaction, Budget, Import, Holding, Savings, Profile
  src/ui/                theme, kit (buttons, inputs, sheets, dialogs, toasts), money strip,
                         transaction list, date picker, categories, formatting
  src/utils/             portfolioSync.js, statementImport.js, spreadsheetReader.js (identical to
                         the web copies; `npm run check:shared` in the repo root checks this),
                         data.js (summaries, backup), files.js (pick / share files)
```

## Good to know

- Changing the profile photo is done on the website; the phone shows it.
- The whole portfolio is one Firestore document (1 MB limit). Profile shows how much is used.
- Old binary Excel 97–2003 `.xls` files and PDFs can't be imported; download CSV or `.xlsx`
  from net banking instead.
