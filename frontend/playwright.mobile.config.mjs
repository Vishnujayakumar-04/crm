// End-to-end tests for the MOBILE app, run in a phone-sized browser through react-native-web.
// Same emulators as the website tests, so nothing touches real data.
// 1) firebase emulators:start --only auth,firestore --project demo-crm   (needs Java 11+)
// 2) cd mobile && npm run build:web:e2e
// 3) cd frontend && npm run e2e:mobile
//    Starts a small static server for mobile/dist-e2e, plus the website in e2e mode, because one
//    test opens both on the same account to check they sync.
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e-mobile',
  testMatch: /.*\.spec\.mjs$/,
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  webServer: [
    {
      command: 'node e2e-mobile/serve.mjs 5175',
      url: 'http://127.0.0.1:5175',
      reuseExistingServer: true,
      timeout: 20_000
    },
    {
      command: 'node node_modules/vite/bin/vite.js --mode e2e --port 5174 --strictPort --host 127.0.0.1',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: true,
      timeout: 60_000
    }
  ],
  use: {
    baseURL: 'http://127.0.0.1:5175',
    channel: 'chrome',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    acceptDownloads: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: devices['Pixel 7'].userAgent
  },
  projects: [{ name: 'phone-app' }]
})
