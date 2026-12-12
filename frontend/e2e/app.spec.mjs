// Full user journeys through the real UI, synced through the Firebase emulators.
import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import { seedUser, readCloudPortfolio, samplePortfolio } from './helpers/seed.mjs'
import { monthKey, monthLabel, shiftMonth, toLocalDateString } from '../src/utils/portfolioSync.js'

const PASSWORD = 'test1234'
let counter = 0
const uniqueEmail = (tag) => `${tag}-${Date.now()}-${++counter}@example.com`

let pageErrors = []
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
})
test.afterEach(async ({ page }) => {
  expect(pageErrors, 'no uncaught errors in the page').toEqual([])
  if (!page.isClosed()) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => 0)
    expect(overflow, 'page must not scroll sideways').toBeLessThanOrEqual(1)
  }
})

async function login(page, email) {
  await page.goto('/')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Add transaction' }).filter({ visible: true })).toBeVisible({ timeout: 20_000 })
}

async function freshUser(page, tag, portfolio) {
  const email = uniqueEmail(tag)
  await seedUser({ email, name: 'Asha Kumar', portfolio })
  await login(page, email)
  return email
}

const dialog = (page) => page.getByRole('dialog').last()
const hero = (page) => page.locator('.text-hero').first()
const fab = (page) => page.getByRole('button', { name: 'Add transaction' }).filter({ visible: true })

async function go(page, name) {
  if (name === 'Profile') {
    await page.getByRole('button', { name: /Profile and settings|Asha Kumar/ }).filter({ visible: true }).first().click()
  } else {
    await page.getByRole('navigation', { name: 'Main' }).filter({ visible: true }).getByRole('button', { name, exact: true }).click()
  }
}

async function addTransaction(page, { kind = 'expense', amount, category, description, date }) {
  await fab(page).click()
  const d = dialog(page)
  if (kind === 'income') await d.getByRole('radio', { name: 'Income' }).click()
  await d.getByLabel('Amount').fill(String(amount))
  await d.getByRole('radio', { name: category, exact: true }).click()
  if (description) await d.getByLabel(/What was it for|From/).fill(description)
  if (date) await d.locator('#txn-date').fill(date)
  await d.getByRole('button', { name: kind === 'income' ? 'Add income' : 'Add expense' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function setBudget(page, amount, limits = {}) {
  await page.getByRole('button', { name: /Set .* budget|^Edit$|Set budget/ }).filter({ visible: true }).first().click()
  const d = dialog(page)
  await d.getByLabel('Budget amount').fill(String(amount))
  for (const [cat, value] of Object.entries(limits)) {
    const input = d.locator(`[id="limit-${cat}"]`)
    if (!(await input.count())) await d.getByRole('button', { name: /Show all/ }).click()
    await d.locator(`[id="limit-${cat}"]`).fill(String(value))
  }
  await d.getByRole('button', { name: 'Save budget' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function cloudEventually(email, predicate, timeout = 20_000) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeout) {
    last = await readCloudPortfolio({ email })
    if (last && predicate(last)) return last
    await new Promise((r) => setTimeout(r, 700))
  }
  throw new Error(`cloud never matched; last = ${JSON.stringify(last)?.slice(0, 400)}`)
}

const ddmmyyyy = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`

// ---------------------------------------------------------------------------

test('sign-in errors, forgot password and back', async ({ page }) => {
  const email = uniqueEmail('forgot')
  await seedUser({ email, name: 'Ravi', portfolio: {} })
  await page.goto('/')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('not-the-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText(/Incorrect email or password/)).toBeVisible()

  // show / hide password
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
  await page.getByRole('button', { name: 'Hide password' }).click()

  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await page.getByLabel('Registered email address').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to sign in' }).click()
  await expect(page.getByLabel('Email address')).toBeVisible()
})

test('sign up through the form and land on an empty month', async ({ page }) => {
  const email = uniqueEmail('signup')
  await page.goto('/')
  await page.getByRole('button', { name: 'Create account' }).click()
  // Fields are found by their visible labels, which also checks the labels are wired to the inputs
  await page.getByLabel('Full name').fill('New Person')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Phone number').fill('+91 98765 43210')
  await page.getByLabel('Create password').fill('abc')
  await expect(page.getByText('At least 6 characters (not yet)')).toBeVisible()
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('at least 6 characters')
  await page.getByLabel('Create password').fill(PASSWORD)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await expect(page.getByText('Both passwords match (done)')).toBeVisible()
  await page.locator('form').getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'How much do you have to spend this month?' })).toBeVisible({ timeout: 20_000 })
  await expect(page.getByText('No transactions yet')).toBeVisible()
})

test('monthly budget: set ₹10,000, spend from it, edit, delete and undo', async ({ page }) => {
  const email = await freshUser(page, 'budget')
  await setBudget(page, 10000)
  await expect(hero(page)).toHaveText('₹10,000')
  await expect(page.getByText('left', { exact: true })).toBeVisible()

  await addTransaction(page, { amount: 250, category: 'Food', description: 'Swiggy dinner' })
  await expect(hero(page)).toHaveText('₹9,750')
  await expect(page.getByRole('button', { name: /Swiggy dinner/ })).toBeVisible()

  await addTransaction(page, { kind: 'income', amount: 45000, category: 'Salary', description: 'Acme salary' })
  await expect(hero(page)).toHaveText('₹9,750') // income does not change a set budget

  // Edit the amount
  await page.getByRole('button', { name: /Swiggy dinner/ }).click()
  await dialog(page).getByLabel('Amount').fill('300')
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(hero(page)).toHaveText('₹9,700')

  // Delete, undo, delete again
  await page.getByRole('button', { name: /Swiggy dinner/ }).click()
  await dialog(page).getByRole('button', { name: 'Delete' }).click()
  await dialog(page).getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(hero(page)).toHaveText('₹10,000')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(hero(page)).toHaveText('₹9,700')

  const cloud = await cloudEventually(email, (p) => p.expenses.some((e) => e.amount === 300) && p.budgets.some((b) => b.amount === 10000))
  expect(cloud.income.map((i) => i.amount)).toEqual([45000])
})

test('category limits warn, and overspending turns the month red', async ({ page }) => {
  await freshUser(page, 'limits')
  await setBudget(page, 10000, { Food: 500 })
  await addTransaction(page, { amount: 650, category: 'Food', description: 'Team lunch' })
  await expect(page.getByText('₹150 over the limit')).toBeVisible()
  await addTransaction(page, { amount: 9800, category: 'Shopping', description: 'New phone' })
  await expect(hero(page)).toHaveText('₹450')
  await expect(page.getByText('over budget')).toBeVisible()
  await expect(hero(page)).toHaveClass(/text-brick/)
})

test('bank statement import: categorises, imports, and skips duplicates on re-import', async ({ page }) => {
  const email = await freshUser(page, 'import')
  const today = new Date()
  const first = new Date(today.getFullYear(), today.getMonth(), 1)
  const csv = [
    'HDFC BANK Ltd.,,,,,,',
    'Statement of account,,,,,,',
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    `${ddmmyyyy(first)},SALARY ACME PVT LTD,0001,${ddmmyyyy(first)},,"50,000.00","62,000.00"`,
    `${ddmmyyyy(first)},UPI-SWIGGY-SWIGGY@ICICI-123456-PAYMENT,0002,${ddmmyyyy(first)},320.00,,"61,680.00"`,
    `${ddmmyyyy(today)},POS 4321XXXX BIGBASKET BANGALORE,0003,${ddmmyyyy(today)},"1,250.50",,"60,429.50"`,
    `${ddmmyyyy(today)},UPI/998877/UBER INDIA/uber@axis,0004,${ddmmyyyy(today)},230.00,,"60,199.50"`
  ].join('\n')
  const file = { name: 'hdfc-statement.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }

  await page.getByRole('button', { name: 'Import statement' }).filter({ visible: true }).first().click()
  await dialog(page).getByLabel('Account name').fill('HDFC Savings')
  await dialog(page).locator('input[type="file"]').setInputFiles(file)
  await expect(dialog(page).getByText('4 transactions found')).toBeVisible()
  await expect(dialog(page).getByLabel('Category for Swiggy', { exact: true })).toHaveValue('Food')
  await expect(dialog(page).getByLabel('Category for POS 4321XXXX BIGBASKET BANGALORE')).toHaveValue('Groceries')
  await expect(dialog(page).getByLabel(/Category for Uber India/i)).toHaveValue('Travel')
  await dialog(page).getByRole('button', { name: 'Import 4 transactions' }).click()
  await expect(page.getByText('Imported 4 transactions')).toBeVisible()

  // No budget set, so the month's income (₹50,000) is what you have
  await expect(hero(page)).toHaveText(`₹${(50000 - 320 - 1250.5 - 230).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`)

  // Same file again: everything is recognised
  await page.getByRole('button', { name: 'Import statement' }).filter({ visible: true }).first().click()
  await dialog(page).locator('input[type="file"]').setInputFiles(file)
  await expect(dialog(page).getByText(/4 look like transactions you already have/)).toBeVisible()
  await expect(dialog(page).getByRole('button', { name: 'Import 0 transactions' })).toBeDisabled()
  await page.keyboard.press('Escape')

  const cloud = await cloudEventually(email, (p) => p.expenses.length === 3 && p.income.length === 1)
  expect(cloud.expenses.every((e) => e.source === 'import' && e.account === 'HDFC Savings' && e.importRef)).toBe(true)
})

test('money screen: month switcher, search, filters and CSV download', async ({ page }) => {
  await freshUser(page, 'money', samplePortfolio())
  await go(page, 'Money')
  const thisMonth = monthLabel(monthKey())
  await expect(page.getByRole('heading', { name: thisMonth })).toBeVisible()

  await page.getByLabel('Search transactions').fill('swiggy')
  await expect(page.getByRole('button', { name: /Swiggy/ }).first()).toBeVisible()
  await expect(page.getByRole('button', { name: /House rent/ })).toHaveCount(0)
  await page.getByRole('button', { name: /Clear filters/ }).click()

  await page.getByRole('radio', { name: 'Income' }).click()
  await expect(page.getByRole('button', { name: /Salary credit/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /House rent/ })).toHaveCount(0)
  await page.getByRole('radio', { name: 'All' }).click()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download this month as CSV' }).click()
  const file = await download
  const text = fs.readFileSync(await file.path(), 'utf8')
  expect(text).toContain('House rent')
  expect(text.split('\n')[0]).toContain('Date')

  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByRole('heading', { name: monthLabel(shiftMonth(monthKey(), -1)) })).toBeVisible()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByText(/No transactions in/)).toBeVisible()
  await page.getByRole('button', { name: 'This month', exact: true }).click()
  await expect(page.getByRole('heading', { name: thisMonth })).toBeVisible()

  await page.getByRole('radio', { name: 'Budget' }).click()
  await expect(page.getByText('Category limits', { exact: true })).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Food spending' })).toBeVisible()
})

test('wealth: add, edit and remove an investment and a fixed deposit', async ({ page }) => {
  const email = await freshUser(page, 'wealth')
  await go(page, 'Wealth')
  await page.getByRole('button', { name: 'Add investment' }).first().click()
  let d = dialog(page)
  await d.getByLabel('Name or symbol').fill('INFY')
  await d.getByLabel('Units').fill('10')
  await d.getByLabel('Avg. buy price').fill('1500')
  await d.getByLabel('Current price').fill('1600')
  await expect(d.getByText('+6.7%')).toBeVisible()
  await d.getByRole('button', { name: 'Add investment' }).click()
  await expect(page.locator('.text-hero')).toHaveText('₹16,000')

  await page.getByRole('button', { name: /INFY/ }).click()
  await dialog(page).getByLabel('Current price').fill('1400')
  await dialog(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('button', { name: /INFY/ })).toContainText('−6.7%')

  await page.getByRole('radio', { name: 'Savings' }).click()
  await page.getByRole('button', { name: 'Add savings' }).first().click()
  d = dialog(page)
  await d.getByLabel('Name').fill('HDFC FD 1 year')
  await d.getByLabel('Amount').fill('100000')
  await d.getByLabel(/Interest/).fill('7')
  const start = new Date()
  const end = new Date(start.getFullYear() + 1, start.getMonth(), start.getDate())
  await d.getByLabel('Start date').fill(toLocalDateString(start))
  await d.getByLabel(/Maturity date/).fill(toLocalDateString(end))
  await expect(d.getByText(/Estimated at maturity/)).toContainText('₹1,07,')
  await d.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('.text-hero')).toHaveText('₹1,14,000')

  await page.getByRole('radio', { name: 'Mix' }).click()
  await expect(page.getByRole('cell', { name: 'Fixed Deposit' })).toBeVisible()

  await page.getByRole('radio', { name: 'Investments' }).click()
  await page.getByRole('button', { name: /INFY/ }).click()
  await dialog(page).getByRole('button', { name: 'Remove' }).click()
  await dialog(page).getByRole('button', { name: 'Remove', exact: true }).click()
  await expect(page.locator('.text-hero')).toHaveText('₹1,00,000')

  const cloud = await cloudEventually(email, (p) => p.holdings.length === 0 && p.savings.length === 1)
  expect(cloud.savings[0].type).toBe('Fixed Deposit')
})

test('insights draw charts from the data', async ({ page }) => {
  await freshUser(page, 'insights', samplePortfolio())
  await go(page, 'Insights')
  await expect(page.getByRole('heading', { name: 'Income and spending' })).toBeVisible()
  await expect(page.locator('.recharts-bar-rectangle').first()).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Top places' })).toBeVisible()
  await expect(page.locator('.recharts-area-curve')).toBeVisible()
  await page.getByText('Show as table').click()
  await expect(page.getByRole('columnheader', { name: 'Kept' })).toBeVisible()
  await page.getByRole('button', { name: 'Record today' }).click()
  await expect(page.getByText(/recorded for today/)).toBeVisible()
})

test('profile: edit, theme, backup export + restore, delete all, sign out and back in', async ({ page }) => {
  const email = await freshUser(page, 'profile', samplePortfolio())
  await go(page, 'Profile')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await dialog(page).getByLabel('Name').fill('Asha K')
  await dialog(page).getByRole('button', { name: 'Save profile' }).click()
  await expect(page.getByText('Asha K', { exact: true }).filter({ visible: true }).first()).toBeVisible()

  await page.getByRole('radio', { name: 'Dark' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('radio', { name: 'Light' }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export backup/ }).click()
  const backupPath = await (await download).path()
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'))
  expect(backup.expenses.length).toBeGreaterThan(5)

  // Delete everything (must type DELETE)
  await page.getByRole('button', { name: /Delete all records/ }).click()
  const confirmBtn = dialog(page).getByRole('button', { name: 'Delete everything' })
  await expect(confirmBtn).toBeDisabled()
  await dialog(page).getByLabel(/Type DELETE/).fill('delete')
  await confirmBtn.click()
  await expect(page.getByText('34 transactions')).toHaveCount(0)
  await expect(page.getByText(/^0 transactions, 0 investments, 0 savings/)).toBeVisible()

  // Restore it
  await page.locator('input[type="file"][accept*="json"]').setInputFiles(backupPath)
  await dialog(page).getByRole('button', { name: 'Replace my data' }).click()
  await expect(page.getByText(`${backup.expenses.length + backup.income.length} transactions`, { exact: false })).toBeVisible()
  await cloudEventually(email, (p) => p.expenses.length === backup.expenses.length && p.profile.name === 'Asha K')

  // Sign out clears the device; signing back in brings everything back from the cloud
  await page.getByRole('button', { name: /^Sign out/ }).click()
  await dialog(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(page.locator('input[type="email"]')).toBeVisible()
  const leftover = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('portfolio-crm-data-')))
  expect(leftover).toEqual([])
  await login(page, email)
  await expect(hero(page)).toBeVisible()
  await go(page, 'Money')
  await expect(page.getByRole('button', { name: /House rent/ })).toBeVisible()
})

test('two devices: a change on one shows up on the other without refreshing', async ({ page, browser }) => {
  const email = await freshUser(page, 'twodev')
  const other = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' })
  const page2 = await other.newPage()
  page2.on('pageerror', (e) => pageErrors.push(`[device 2] ${e.message}`))
  await login(page2, email)

  await addTransaction(page, { amount: 120, category: 'Food', description: 'Chai and samosa' })
  await expect(page2.getByRole('button', { name: /Chai and samosa/ })).toBeVisible({ timeout: 15_000 })

  await addTransaction(page2, { amount: 999, category: 'Shopping', description: 'Shoes' })
  await expect(page.getByRole('button', { name: /Shoes/ })).toBeVisible({ timeout: 15_000 })
  await other.close()
})

test('offline: changes are kept on the device and sync when back online', async ({ page, context }) => {
  const email = await freshUser(page, 'offline')
  await context.setOffline(true)
  await page.evaluate(() => window.dispatchEvent(new Event('offline')))
  await addTransaction(page, { amount: 75, category: 'Travel', description: 'Auto rickshaw' })
  await expect(page.getByRole('button', { name: /Auto rickshaw/ })).toBeVisible()
  const before = await readCloudPortfolio({ email })
  expect((before?.expenses || []).some((e) => e.description === 'Auto rickshaw')).toBe(false)

  await context.setOffline(false)
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await cloudEventually(email, (p) => p.expenses.some((e) => e.description === 'Auto rickshaw'), 40_000)
})

test('keyboard: sheets close with Escape and validate before saving', async ({ page }) => {
  await freshUser(page, 'keys')
  await fab(page).click()
  await dialog(page).getByRole('button', { name: 'Add expense' }).click()
  await expect(dialog(page).getByText('Enter an amount greater than zero.')).toBeVisible()
  await expect(dialog(page).getByText('Pick a category.')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goto('/#money')
  await expect(page.getByRole('radio', { name: 'Transactions' })).toBeVisible()
  await page.goBack()
})
