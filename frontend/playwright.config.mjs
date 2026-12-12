// End-to-end tests. They run against the local Firebase emulators (never real data).
// 1) firebase emulators:start --only auth,firestore --project demo-crm   (needs Java 11+)
// 2) npm run e2e   (starts the website in e2e mode on port 5174 if it is not already running)
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  testMatch: /.*\.spec\.mjs$/,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [['list']],
  webServer: {
    command: 'node node_modules/vite/bin/vite.js --mode e2e --port 5174 --strictPort --host 127.0.0.1',
    url: 'http://127.0.0.1:5174',
    reuseExistingServer: true,
    timeout: 60_000
  },
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:5174',
    channel: 'chrome',
    reducedMotion: 'reduce',
    trace: 'retain-on-failure',
    acceptDownloads: true
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: devices['Pixel 7'].userAgent } },
    { name: 'desktop', use: { viewport: { width: 1366, height: 900 } } }
  ]
})
