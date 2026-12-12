// End-to-end tests for the mobile app (Expo, run through react-native-web in a phone-sized
// browser). Every journey goes through the real UI and syncs through the Firebase emulators.
import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import { seedUser, readCloudPortfolio, samplePortfolio } from '../e2e/helpers/seed.mjs'
import { monthKey, monthLabel, shiftMonth, toLocalDateString } from '../src/utils/portfolioSync.js'

const PASSWORD = 'test1234'
const WEB_URL = 'http://127.0.0.1:5174/'
let counter = 0
const uniqueEmail = (tag) => `m-${tag}-${Date.now()}-${++counter}@example.com`
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`

let pageErrors = []
test.beforeEach(async ({ page }) => {
  pageErrors = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
})
test.afterEach(async ({ page }) => {
  expect(pageErrors, 'no uncaught errors in the app').toEqual([])
  if (!page.isClosed()) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => 0)
    expect(overflow, 'app must not scroll sideways').toBeLessThanOrEqual(1)
  }
})

const fab = (page) => page.getByRole('button', { name: 'Add transaction' })
const sheet = (page) => page.getByRole('dialog').last()
const alert = (page) => page.getByRole('alertdialog')
const left = (page) => page.getByTestId('month-left')
const tab = (page, name) => page.getByRole('tab', { name, exact: true }).click()

async function login(page, email) {
  await page.goto('/')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(fab(page)).toBeVisible({ timeout: 30_000 })
}

async function freshUser(page, tag, portfolio) {
  const email = uniqueEmail(tag)
  await seedUser({ email, name: 'Asha Kumar', portfolio })
  await login(page, email)
  return email
}

async function closedSheets(page) {
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

async function addTransaction(page, { kind = 'expense', amount, category, description }) {
  await fab(page).click()
  const d = sheet(page)
  if (kind === 'income') await d.getByRole('radio', { name: 'Income', exact: true }).click()
  await d.getByLabel('Amount').fill(String(amount))
  await d.getByRole('radio', { name: category, exact: true }).click()
  if (description) await d.getByLabel(kind === 'income' ? 'From' : 'What was it for?').fill(description)
  await d.getByRole('button', { name: kind === 'income' ? 'Add income' : 'Add expense', exact: true }).click()
  await closedSheets(page)
}

async function cloudEventually(email, predicate, timeout = 25_000) {
  const start = Date.now()
  let last
  while (Date.now() - start < timeout) {
    last = await readCloudPortfolio({ email })
    if (last && predicate(last)) return last
    await new Promise((r) => setTimeout(r, 700))
  }
  throw new Error(`cloud never matched; last = ${JSON.stringify(last)?.slice(0, 400)}`)
}

test('sign up, set ₹10,000 for the month and spend from it', async ({ page }) => {
  const email = uniqueEmail('signup')
  await page.goto('/')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByLabel('Full name').fill('Asha Kumar')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Create password').fill(PASSWORD)
  await page.getByLabel('Confirm password').fill('different')
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText(/do not match|match/i)
  await page.getByLabel('Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account', exact: true }).click()
  await expect(fab(page)).toBeVisible({ timeout: 30_000 })

  // Empty month: the app asks how much there is to spend
  await expect(page.getByRole('heading', { name: 'How much do you have to spend this month?' })).toBeVisible()
  await page.getByRole('button', { name: /^Set .* budget$/ }).click()
  await sheet(page).getByLabel('Budget amount').fill('10000')
  await sheet(page).getByRole('button', { name: 'Save budget' }).click()
  await closedSheets(page)
  await expect(left(page)).toHaveText('₹10,000')

  await addTransaction(page, { amount: 450, category: 'Food', description: 'Swiggy dinner' })
  await expect(page.getByText(/Expense of ₹450 added/)).toBeVisible()
  await expect(left(page)).toHaveText('₹9,550')
  await addTransaction(page, { amount: 1250.5, category: 'Groceries', description: 'BigBasket' })
  await expect(left(page)).toHaveText('₹8,300') // 10,000 − 450 − 1,250.50, shown in whole rupees
  await expect(page.getByRole('button', { name: 'BigBasket, minus ₹1,250.50' })).toBeVisible()

  // Typing a description seen before picks its category again
  await fab(page).click()
  await sheet(page).getByLabel('What was it for?').fill('Swig')
  await sheet(page).getByRole('button', { name: 'Use Swiggy dinner' }).click()
  await expect(sheet(page).getByRole('radio', { name: 'Food', exact: true })).toHaveAttribute('aria-checked', 'true')
  await sheet(page).getByRole('button', { name: 'Close' }).last().click()
  await closedSheets(page)

  // Saving with nothing filled in explains what is missing
  await fab(page).click()
  await sheet(page).getByRole('button', { name: 'Add expense', exact: true }).click()
  await expect(sheet(page).getByText('Enter an amount greater than zero.')).toBeVisible()
  await expect(sheet(page).getByText('Pick a category.')).toBeVisible()
  await sheet(page).getByRole('button', { name: 'Close' }).last().click()

  const cloud = await cloudEventually(email, (p) => p.expenses.length === 2 && p.budgets.some((b) => b.amount === 10000))
  expect(cloud.budgets[0].id).toBe(`budget-${monthKey()}`)
  expect(cloud.profile.name).toBe('Asha Kumar')
})

test('edit, delete and undo a transaction', async ({ page }) => {
  const email = await freshUser(page, 'edit', samplePortfolio())
  await tab(page, 'Money')
  await page.getByRole('button', { name: /^Zomato dinner, minus ₹450$/ }).click()
  await expect(sheet(page)).toHaveAccessibleName('Edit transaction')
  await sheet(page).getByLabel('Amount').fill('520')
  await sheet(page).getByRole('button', { name: 'Save changes' }).click()
  await closedSheets(page)
  await expect(page.getByText('Transaction updated')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Zomato dinner, minus ₹520' })).toBeVisible()

  // Expense -> income moves it to the other list
  await page.getByRole('button', { name: 'Zomato dinner, minus ₹520' }).click()
  await sheet(page).getByRole('radio', { name: 'Income', exact: true }).click()
  await sheet(page).getByRole('radio', { name: 'Refund', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('button', { name: 'Zomato dinner, plus ₹520' })).toBeVisible()
  const thisMonthZomato = (e) => e.description === 'Zomato dinner' && e.date.startsWith(monthKey())
  await cloudEventually(email, (p) => p.income.some(thisMonthZomato) && !p.expenses.some(thisMonthZomato))

  // Delete asks first, then offers Undo
  await page.getByRole('button', { name: /^Netflix, minus/ }).click()
  await sheet(page).getByRole('button', { name: 'Delete' }).click()
  await expect(alert(page)).toHaveAccessibleName('Delete this transaction?')
  await alert(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(alert(page)).toHaveCount(0)
  await sheet(page).getByRole('button', { name: 'Delete' }).click()
  await alert(page).getByRole('button', { name: 'Delete' }).click()
  await closedSheets(page)
  await expect(page.getByRole('button', { name: /^Netflix, minus/ })).toHaveCount(0)
  await cloudEventually(email, (p) => !p.expenses.some((e) => e.description === 'Netflix' && e.date.startsWith(monthKey())))
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: /^Netflix, minus/ })).toBeVisible()
  await cloudEventually(email, (p) => p.expenses.some((e) => e.description === 'Netflix' && e.date.startsWith(monthKey())))
})

test('budget with category limits shows what is over', async ({ page }) => {
  const seed = samplePortfolio()
  const spent = seed.expenses.filter((e) => e.date.startsWith(monthKey()) && e.category !== 'Transfers').reduce((sum, e) => sum + e.amount, 0)
  const email = await freshUser(page, 'limits', seed)
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const d = sheet(page)
  await expect(d.getByLabel('Budget amount')).toHaveValue('30,000')
  await d.getByLabel('Budget amount').fill('25000')
  await d.getByLabel('Food limit').fill('500')
  await d.getByRole('button', { name: /^Show all \d+ categories$/ }).click()
  await d.getByLabel('Entertainment limit').fill('1500')
  await d.getByRole('button', { name: 'Save budget' }).click()
  await closedSheets(page)
  await expect(page.getByText('Budget saved')).toBeVisible()

  await expect(left(page)).toHaveText(inr(Math.abs(25000 - spent)))
  await expect(page.getByText('₹299 over the limit')).toBeVisible() // Food: 349 + 450 = 799 of 500

  // Budget view on the Money tab shows the same limits
  await tab(page, 'Money')
  await page.getByRole('radio', { name: 'Budget', exact: true }).click()
  await expect(page.getByText(/of ₹500/).first()).toBeVisible()

  // Remove asks first
  await page.getByRole('button', { name: 'Edit budget' }).click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await alert(page).getByRole('button', { name: 'Remove budget' }).click()
  await closedSheets(page)
  await cloudEventually(email, (p) => p.budgets.length === 0)
})

test('import a bank statement (CSV) and skip duplicates the second time', async ({ page }) => {
  const email = await freshUser(page, 'import')
  const today = new Date()
  const first = new Date(today.getFullYear(), today.getMonth(), 1)
  const ddmmyyyy = (d) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`
  const csv = [
    'Statement of account,,,,,,',
    'Date,Narration,Chq./Ref.No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance',
    `${ddmmyyyy(first)},SALARY ACME PVT LTD,0001,${ddmmyyyy(first)},,"50,000.00","62,000.00"`,
    `${ddmmyyyy(first)},UPI-SWIGGY-SWIGGY@ICICI-123456-PAYMENT,0002,${ddmmyyyy(first)},320.00,,"61,680.00"`,
    `${ddmmyyyy(today)},POS 4321XXXX BIGBASKET BANGALORE,0003,${ddmmyyyy(today)},"1,250.50",,"60,429.50"`,
    `${ddmmyyyy(today)},UPI/998877/UBER INDIA/uber@axis,0004,${ddmmyyyy(today)},230.00,,"60,199.50"`
  ].join('\n')
  const file = { name: 'hdfc-statement.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }

  await page.getByRole('button', { name: 'Import statement' }).first().click()
  await sheet(page).getByLabel('Account name').fill('HDFC Savings')
  let chooser = page.waitForEvent('filechooser')
  await sheet(page).getByRole('button', { name: 'Choose a statement file' }).click()
  await (await chooser).setFiles(file)
  await expect(sheet(page)).toContainText('4 transactions found')
  await expect(sheet(page).getByRole('button', { name: 'Category for Swiggy: Food' })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: /Category for POS 4321XXXX BIGBASKET BANGALORE: Groceries/ })).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: /Category for Uber India: Travel/i })).toBeVisible()

  // Change one category from the review list
  await sheet(page).getByRole('button', { name: /Category for Uber India/i }).click()
  await sheet(page).getByRole('radiogroup', { name: /Category for Uber India/i }).getByRole('radio', { name: 'Fuel' }).click()
  await expect(sheet(page).getByRole('button', { name: /Category for Uber India: Fuel/i })).toBeVisible()

  await sheet(page).getByRole('button', { name: 'Import 4 transactions' }).click()
  await closedSheets(page)
  await expect(page.getByText('Imported 4 transactions')).toBeVisible()
  // No budget, so this month's income is what there is to spend
  await expect(left(page)).toHaveText(inr(50000 - 320 - 1250.5 - 230))

  // Same file again: everything is recognised as already added
  await page.getByRole('button', { name: 'Import statement' }).first().click()
  chooser = page.waitForEvent('filechooser')
  await sheet(page).getByRole('button', { name: 'Choose a statement file' }).click()
  await (await chooser).setFiles(file)
  await expect(sheet(page).getByText(/4 look like transactions you already have/)).toBeVisible()
  await expect(sheet(page).getByRole('button', { name: 'Import 0 transactions' })).toBeDisabled()
  await sheet(page).getByRole('button', { name: 'Back' }).click()
  await sheet(page).getByRole('button', { name: 'Close' }).last().click()

  const cloud = await cloudEventually(email, (p) => p.expenses.length === 3 && p.income.length === 1)
  expect(cloud.expenses.every((e) => e.source === 'import' && e.account === 'HDFC Savings' && e.importRef)).toBe(true)
  expect(cloud.expenses.find((e) => /uber/i.test(e.description)).category).toBe('Fuel')
})

test('money tab: months, search, filters and CSV export', async ({ page }) => {
  await freshUser(page, 'money', samplePortfolio())
  await tab(page, 'Money')
  await expect(page.getByRole('heading', { name: monthLabel(monthKey()) })).toBeVisible()

  await page.getByLabel('Search transactions').fill('swiggy')
  await expect(page.getByRole('button', { name: /^Swiggy order/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^House rent/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear search' }).click()
  await expect(page.getByRole('button', { name: /^House rent/ })).toBeVisible()

  await page.getByRole('radio', { name: 'Income', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Salary credit/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^House rent/ })).toHaveCount(0)
  await page.getByRole('radio', { name: 'All', exact: true }).click()
  await page.getByRole('radio', { name: 'Bills', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Airtel postpaid/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^House rent/ })).toHaveCount(0)
  await page.getByRole('radio', { name: 'All categories', exact: true }).click()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export this month as CSV' }).click()
  const text = fs.readFileSync(await (await download).path(), 'utf8')
  expect(text.split('\n')[0]).toContain('Date')
  expect(text).toContain('House rent')

  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByRole('heading', { name: monthLabel(shiftMonth(monthKey(), -1)) })).toBeVisible()
  await expect(page.getByRole('button', { name: /^House rent/ })).toBeVisible()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByText(/No transactions in/)).toBeVisible()
  await page.getByRole('button', { name: 'This month', exact: true }).click()
  await expect(page.getByRole('heading', { name: monthLabel(monthKey()) })).toBeVisible()
})

test('wealth: add, edit and remove investments and savings', async ({ page }) => {
  const email = await freshUser(page, 'wealth')
  await tab(page, 'Wealth')
  await page.getByRole('button', { name: 'Add investment' }).first().click()
  let d = sheet(page)
  await d.getByLabel('Name or symbol').fill('Infosys')
  await d.getByRole('radio', { name: 'Stock', exact: true }).click()
  await d.getByLabel('Units').fill('10')
  await d.getByLabel('Avg. buy price').fill('1500')
  await d.getByLabel('Current price').fill('1650')
  await expect(d).toContainText('+₹1,500') // gain shown before saving
  await expect(d).toContainText('+10.0%')
  await d.getByRole('button', { name: 'Add investment' }).click()
  await closedSheets(page)
  await expect(page.getByRole('button', { name: /INFOSYS|Infosys/ })).toBeVisible()
  await expect(page.getByText('₹16,500').first()).toBeVisible()

  // Edit the price
  await page.getByRole('button', { name: /INFOSYS|Infosys/ }).click()
  await sheet(page).getByLabel('Current price').fill('1400')
  await sheet(page).getByRole('button', { name: 'Save changes' }).click()
  await closedSheets(page)
  await expect(page.getByText('−6.7%').first()).toBeVisible()

  // A fixed deposit with a maturity date
  await page.getByRole('radio', { name: 'Savings', exact: true }).click()
  await page.getByRole('button', { name: 'Add savings' }).first().click()
  d = sheet(page)
  await d.getByLabel('Name', { exact: true }).fill('SBI FD')
  await d.getByRole('radio', { name: 'Fixed Deposit', exact: true }).click()
  await d.getByLabel(/^Amount|Balance/).fill('100000')
  await d.getByLabel('Interest % a year').fill('7')
  await expect(d.getByText('Maturity date', { exact: true })).toBeVisible()
  await d.getByRole('button', { name: 'Add savings' }).click()
  await closedSheets(page)
  await expect(page.getByRole('button', { name: /SBI FD/ })).toBeVisible()

  await page.getByRole('radio', { name: 'Mix', exact: true }).click()
  await expect(page.getByText('Fixed Deposit').first()).toBeVisible()

  // Net worth = 14,000 + 1,00,000
  await expect(page.getByText('₹1,14,000').first()).toBeVisible()
  await cloudEventually(email, (p) => p.holdings.length === 1 && p.savings.length === 1)

  // Remove with Undo
  await page.getByRole('radio', { name: 'Savings', exact: true }).click()
  await page.getByRole('button', { name: /SBI FD/ }).click()
  await sheet(page).getByRole('button', { name: 'Remove' }).click()
  await alert(page).getByRole('button', { name: 'Remove' }).click()
  await closedSheets(page)
  await expect(page.getByRole('button', { name: /SBI FD/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: /SBI FD/ })).toBeVisible()
})

test('insights: chart, table, categories and net worth snapshot', async ({ page }) => {
  const email = await freshUser(page, 'insights', samplePortfolio())
  await tab(page, 'Insights')
  await expect(page.getByRole('img', { name: 'Bar chart of income and spending for the last six months' })).toBeVisible()
  await page.getByRole('button', { name: /Show as table/ }).click()
  await expect(page.getByRole('button', { name: /Hide table/ })).toBeVisible()
  await expect(page.getByText('Rent').first()).toBeVisible()
  await page.getByRole('button', { name: 'Previous month' }).click()
  await expect(page.getByText(monthLabel(shiftMonth(monthKey(), -1), { month: 'short', year: 'numeric' }), { exact: true }).last()).toBeVisible()
  await page.getByRole('button', { name: 'Record today' }).click()
  await expect(page.getByText(/recorded for today/)).toBeVisible()
  const cloud = await cloudEventually(email, (p) => p.history.some((h) => h.id === `snap-${toLocalDateString(new Date())}`))
  expect(cloud.history.filter((h) => h.id === `snap-${toLocalDateString(new Date())}`)).toHaveLength(1)
})

test('profile: theme, edit profile, backup, delete all, restore and sign out', async ({ page }) => {
  const email = await freshUser(page, 'profile', samplePortfolio())
  await page.getByRole('button', { name: 'Profile and settings' }).click()
  await expect(page.getByText(/Everything is saved to the cloud|Syncing/).first()).toBeVisible()

  // Theme
  const bg = () => page.evaluate(() => getComputedStyle(document.querySelector('#root > div > div') || document.body).backgroundColor)
  await page.getByRole('radio', { name: 'Dark', exact: true }).click()
  await expect.poll(bg).toBe('rgb(14, 18, 17)')
  await page.getByRole('radio', { name: 'Light', exact: true }).click()
  await expect.poll(bg).toBe('rgb(244, 245, 242)')

  // Profile
  await page.getByRole('button', { name: 'Edit profile' }).click()
  await sheet(page).getByLabel('Name', { exact: true }).fill('Asha K')
  await sheet(page).getByLabel('Phone').fill('+91 98765 43210')
  await sheet(page).getByRole('radio', { name: 'Female', exact: true }).click()
  await sheet(page).getByRole('button', { name: 'Save profile' }).click()
  await closedSheets(page)
  await expect(page.getByText('Asha K', { exact: true })).toBeVisible()

  // Backup
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /Export backup/ }).click()
  const backupPath = await (await download).path()
  const backup = JSON.parse(fs.readFileSync(backupPath, 'utf8'))
  expect(backup.expenses.length).toBeGreaterThan(10)

  // Delete everything needs the word DELETE
  await page.getByRole('button', { name: /Delete all records/ }).click()
  await expect(alert(page).getByRole('button', { name: 'Delete everything' })).toBeDisabled()
  await alert(page).getByLabel('Type DELETE to confirm').fill('DELETE')
  await alert(page).getByRole('button', { name: 'Delete everything' }).click()
  await expect(page.getByText('All records deleted')).toBeVisible()
  await cloudEventually(email, (p) => p.expenses.length === 0 && p.holdings.length === 0)
  await tab(page, 'Home')
  await expect(page.getByRole('heading', { name: 'How much do you have to spend this month?' })).toBeVisible()

  // Restore
  await page.getByRole('button', { name: 'Profile and settings' }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: /Restore from backup/ }).click()
  await (await chooser).setFiles({ name: 'backup.json', mimeType: 'application/json', buffer: fs.readFileSync(backupPath) })
  await alert(page).getByRole('button', { name: 'Replace my data' }).click()
  await expect(page.getByText('Backup restored')).toBeVisible()
  await cloudEventually(email, (p) => p.expenses.length === backup.expenses.length && p.holdings.length === backup.holdings.length)

  // Change password sends a reset email (emulator accepts it)
  await page.getByRole('button', { name: /Change password/ }).click()
  await expect(page.getByText(/Password reset link sent/)).toBeVisible()

  // Sign out
  await page.getByRole('button', { name: /^Sign out/ }).click()
  await alert(page).getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({ timeout: 20_000 })
  const keys = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('portfolio_')))
  expect(keys).toEqual([])
})

test('sign-in errors, forgot password and back', async ({ page }) => {
  const email = uniqueEmail('auth')
  await seedUser({ email, name: 'Asha Kumar' })
  await page.goto('/')
  await page.getByLabel('Email address').fill(email)
  await page.getByLabel('Password', { exact: true }).fill('wrong-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Incorrect email or password')
  await expect(page.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Show password' }).click()
  await expect(page.getByLabel('Password', { exact: true })).not.toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: 'Hide password' }).click()
  await page.getByRole('button', { name: 'Forgot password?' }).click()
  await page.getByLabel('Email address').fill(email)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible()
  await page.getByRole('button', { name: 'Back to sign in' }).click()
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible()
})

test('two devices stay in sync live', async ({ page, browser }) => {
  const email = await freshUser(page, 'sync', samplePortfolio())
  const other = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  const page2 = await other.newPage()
  await login(page2, email)
  const before = await left(page2).innerText()

  await addTransaction(page, { amount: 700, category: 'Travel', description: 'Ola airport' })
  await expect(page2.getByRole('button', { name: 'Ola airport, minus ₹700' })).toBeVisible({ timeout: 20_000 })
  const n = (s) => Number(s.replace(/[^\d]/g, ''))
  await expect.poll(async () => n(await left(page2).innerText())).toBe(n(before) - 700)

  // And back the other way
  await page2.getByRole('button', { name: 'Ola airport, minus ₹700' }).click()
  await sheet(page2).getByRole('button', { name: 'Delete' }).click()
  await alert(page2).getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('button', { name: 'Ola airport, minus ₹700' })).toHaveCount(0, { timeout: 20_000 })
  await other.close()
})

test('the website and the phone app share the same data live', async ({ page, browser }) => {
  const email = await freshUser(page, 'web-sync', samplePortfolio())
  const webContext = await browser.newContext({ viewport: { width: 1366, height: 900 } })
  const web = await webContext.newPage()
  await web.goto(WEB_URL)
  await web.getByLabel('Email address').fill(email)
  await web.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await web.getByRole('button', { name: 'Sign in', exact: true }).click()
  const webFab = web.getByRole('button', { name: 'Add transaction' }).filter({ visible: true })
  await expect(webFab).toBeVisible({ timeout: 30_000 })

  // Added on the website -> shows on the phone
  await webFab.click()
  const d = web.getByRole('dialog').last()
  await d.getByLabel('Amount').fill('640')
  await d.getByRole('radio', { name: 'Shopping', exact: true }).click()
  await d.getByLabel(/What was it for/).fill('Decathlon shoes')
  await d.getByRole('button', { name: 'Add expense' }).click()
  await expect(page.getByRole('button', { name: 'Decathlon shoes, minus ₹640' })).toBeVisible({ timeout: 20_000 })

  // Added on the phone -> shows on the website
  await addTransaction(page, { kind: 'income', amount: 3000, category: 'Freelance', description: 'Logo design' })
  await expect(web.getByText('Logo design').filter({ visible: true }).first()).toBeVisible({ timeout: 20_000 })

  // Both show the same money left this month
  const n = (s) => Number(s.replace(/[^\d]/g, ''))
  await expect.poll(async () => n(await web.locator('.text-hero').first().innerText())).toBe(n(await left(page).innerText()))
  await webContext.close()
})
