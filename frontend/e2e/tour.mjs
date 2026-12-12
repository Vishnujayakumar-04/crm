// Screenshot tour: seeds a demo user in the emulators, logs in and captures every
// screen and sheet at phone + desktop sizes, light and dark.
// Usage (emulators + `vite --mode e2e` running):
//   node e2e/tour.mjs <outDir> [baseUrl]
import { chromium } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { seedUser, samplePortfolio } from './helpers/seed.mjs'

const outDir = process.argv[2] || 'e2e-screens'
const baseUrl = process.argv[3] || 'http://127.0.0.1:5174'
fs.mkdirSync(outDir, { recursive: true })

const email = `tour-${Date.now()}@example.com`
await seedUser({ email, name: 'Test User', portfolio: samplePortfolio() })

const browser = await chromium.launch({ channel: 'chrome' })
const errors = []
const TABS = ['home', 'money', 'insights', 'wealth', 'profile']

async function tour(label, viewport, isMobile, colorScheme = 'light') {
  const ctx = await browser.newContext({ viewport, isMobile, hasTouch: isMobile, deviceScaleFactor: 1, colorScheme, reducedMotion: 'reduce' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(`[${label}] ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`[${label}] console: ${m.text()}`)
  })
  await page.goto(baseUrl)
  await page.locator('input[type="email"]').fill(email)
  await page.locator('input[type="password"]').fill('test1234')
  await page.locator('button[type="submit"]').click()
  await page.getByText('left', { exact: true }).first().waitFor({ timeout: 15000 })
  const shot = async (name, full = true) => {
    const file = path.join(outDir, `${label}-${name}.png`)
    await page.waitForTimeout(500)
    await page.screenshot({ path: file, fullPage: full })
    console.log('saved', file)
  }
  for (const tab of TABS) {
    await page.evaluate((t) => (window.location.hash = t), tab)
    await page.waitForTimeout(800)
    await shot(tab)
  }
  if (colorScheme === 'light') {
    await page.evaluate(() => (window.location.hash = 'home'))
    await page.waitForTimeout(400)
    await page.getByRole('button', { name: 'Add expense' }).first().click()
    await shot('sheet-transaction', false)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await shot('sheet-budget', false)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Import statement' }).first().click()
    await page.getByText('Choose a statement file').waitFor()
    await shot('sheet-import', false)
    await page.keyboard.press('Escape')
  }
  await ctx.close()
}

await tour('mobile', { width: 390, height: 844 }, true)
await tour('desktop', { width: 1440, height: 900 }, false)
await tour('mobile-dark', { width: 390, height: 844 }, true, 'dark')
await tour('desktop-dark', { width: 1440, height: 900 }, false, 'dark')
await browser.close()
console.log(errors.length ? `ERRORS:\n${errors.join('\n')}` : 'no page errors')
