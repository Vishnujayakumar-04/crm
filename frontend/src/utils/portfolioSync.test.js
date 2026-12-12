// Run: npm test  (from frontend/)  — uses Node's built-in test runner, no extra deps.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applyLocalChange,
  mergePortfolios,
  normalizePortfolio,
  emptyPortfolio,
  portfolioFingerprint,
  parseLocalDate,
  toLocalDateString,
  addMonths,
  isValidDateString,
  estimateMaturity,
  profileWithAccountDefaults,
  computeMonthPlan,
  getMonthBudget,
  shiftMonth,
  monthKey
} from './portfolioSync.js'

const T0 = 1_700_000_000_000

function withExpense(p, exp, now) {
  return applyLocalChange(p, { ...p, expenses: [exp, ...p.expenses] }, now)
}

test('two devices adding different records both survive the merge', () => {
  const base = emptyPortfolio()
  const web = withExpense(base, { id: 'e-web', amount: 100, date: '2026-11-01' }, T0 + 1)
  const phone = withExpense(base, { id: 'e-phone', amount: 50, date: '2026-11-02' }, T0 + 2)
  const merged = mergePortfolios(web, phone)
  assert.deepEqual(merged.expenses.map((e) => e.id).sort(), ['e-phone', 'e-web'])
})

test('empty/stale device cannot wipe the cloud (old login bug)', () => {
  const cloud = withExpense(emptyPortfolio(), { id: 'e1', amount: 100, date: '2026-11-01' }, T0)
  const freshDevice = emptyPortfolio()
  const merged = mergePortfolios(freshDevice, cloud)
  assert.equal(merged.expenses.length, 1)
})

test('newer edit wins over older edit of the same record', () => {
  const base = withExpense(emptyPortfolio(), { id: 'e1', amount: 100, date: '2026-11-01' }, T0)
  const a = applyLocalChange(base, { ...base, expenses: [{ ...base.expenses[0], amount: 200 }] }, T0 + 10)
  const b = applyLocalChange(base, { ...base, expenses: [{ ...base.expenses[0], amount: 300 }] }, T0 + 20)
  assert.equal(mergePortfolios(a, b).expenses[0].amount, 300)
  assert.equal(mergePortfolios(b, a).expenses[0].amount, 300)
})

test('deletion propagates and is not resurrected by a stale copy', () => {
  const base = withExpense(emptyPortfolio(), { id: 'e1', amount: 100, date: '2026-11-01' }, T0)
  const afterDelete = applyLocalChange(base, { ...base, expenses: [] }, T0 + 5)
  assert.ok(afterDelete.deleted['expenses:e1'])
  const merged = mergePortfolios(base /* stale */, afterDelete, T0 + 6)
  assert.equal(merged.expenses.length, 0)
})

test('edit after a delete on another device keeps the record', () => {
  const base = withExpense(emptyPortfolio(), { id: 'e1', amount: 100, date: '2026-11-01' }, T0)
  const deleted = applyLocalChange(base, { ...base, expenses: [] }, T0 + 5)
  const edited = applyLocalChange(base, { ...base, expenses: [{ ...base.expenses[0], amount: 9 }] }, T0 + 9)
  assert.equal(mergePortfolios(deleted, edited, T0 + 10).expenses[0].amount, 9)
})

test('editing preserves fields the editing client does not know about', () => {
  const base = withExpense(emptyPortfolio(), { id: 'e1', amount: 100, date: '2026-11-01', notes: 'web note' }, T0)
  // mobile form rebuilds the object without `notes`
  const mobileEdit = { id: 'e1', amount: 120, date: '2026-11-01', category: 'Food' }
  const next = applyLocalChange(base, { ...base, expenses: [mobileEdit] }, T0 + 1)
  assert.equal(next.expenses[0].notes, 'web note')
  assert.equal(next.expenses[0].amount, 120)
})

test('mobile legacy records normalise to the web shape and drop undefined', () => {
  const p = normalizePortfolio({
    holdings: [{ id: 'h_1726700000000', name: 'TCS', type: 'EQUITY', qty: '2', buy: '3000' }],
    savings: [
      { id: 's_1', name: 'SBI FD', type: 'FD', amount: 100000, interest: 7, tenure: 12, maturityDate: '2027-01-15' },
      { id: 's_2', name: 'Wallet', type: 'SAVINGS', amount: 500, maturityDate: undefined }
    ],
    activities: [{ id: 'act_1726700000000', type: 'BUY', title: 'x', details: 'd', time: 'Just now' }]
  })
  assert.equal(p.holdings[0].type, 'Stock')
  assert.equal(p.holdings[0].qty, 2)
  assert.equal(p.holdings[0].current, 3000)
  assert.equal(p.savings.find((s) => s.id === 's_1').type, 'Fixed Deposit')
  assert.equal(p.savings.find((s) => s.id === 's_1').maturity, '2027-01-15')
  assert.equal(p.savings.find((s) => s.id === 's_1').startDate, '2026-01-15')
  const wallet = p.savings.find((s) => s.id === 's_2')
  assert.equal(wallet.type, 'Savings Account')
  assert.ok(!Object.values(wallet).includes(undefined))
  assert.equal(p.activities[0].subtitle, 'd')
  assert.equal(p.activities[0].time, undefined)
})

test('profile: newer in-app edit wins; signup fields only fill an unedited profile', () => {
  const a = applyLocalChange(emptyPortfolio(), { ...emptyPortfolio(), profile: { name: 'New Name' } }, T0 + 5)
  const merged = mergePortfolios(emptyPortfolio(), a)
  assert.equal(merged.profile.name, 'New Name')
  assert.equal(profileWithAccountDefaults(merged.profile, { displayName: 'Signup' }).name, 'New Name')
  assert.equal(profileWithAccountDefaults({}, { displayName: 'Signup' }).name, 'Signup')
})

test('fingerprint is stable for equal data and changes on edit', () => {
  const p = withExpense(emptyPortfolio(), { id: 'e1', amount: 1, date: '2026-01-01' }, T0)
  assert.equal(portfolioFingerprint(p), portfolioFingerprint(normalizePortfolio(JSON.parse(JSON.stringify(p)))))
  const q = applyLocalChange(p, { ...p, expenses: [{ ...p.expenses[0], amount: 2 }] }, T0 + 1)
  assert.notEqual(portfolioFingerprint(p), portfolioFingerprint(q))
})

test('local dates: YYYY-MM-DD parses as local midnight, not UTC', () => {
  const d = parseLocalDate('2026-11-01')
  assert.equal(d.getDate(), 1)
  assert.equal(d.getHours(), 0)
  assert.equal(toLocalDateString(new Date(2026, 0, 5, 0, 30)), '2026-01-05')
  assert.equal(isValidDateString('2026-02-30'), false)
  assert.equal(isValidDateString('2026-02-28'), true)
  assert.equal(parseLocalDate('garbage'), null)
})

test('addMonths clamps to month end', () => {
  assert.equal(toLocalDateString(addMonths('2026-05-31', -3)), '2026-02-28')
  assert.equal(toLocalDateString(addMonths('2026-01-31', 1)), '2026-02-28')
})

test('maturity: FD quarterly, PPF annual, RD not estimated', () => {
  // 1 year at 8% quarterly = 108243 (365 vs 365.25 day-year gives a few rupees' slack)
  assert.ok(Math.abs(estimateMaturity('Fixed Deposit', 100000, 8, '2026-01-01', '2027-01-01') - 108243) < 10)
  assert.equal(estimateMaturity('FD', 100000, 8, '2026-01-01', '2027-01-01'), estimateMaturity('Fixed Deposit', 100000, 8, '2026-01-01', '2027-01-01'))
  assert.ok(Math.abs(estimateMaturity('PPF', 100000, 7.1, '2026-01-01', '2027-01-01') - 107100) < 20)
  assert.equal(estimateMaturity('Recurring Deposit', 5000, 7, '2026-01-01', '2027-01-01'), null)
})

test('budgets normalise, sort newest first and survive a two-device merge', () => {
  const a = applyLocalChange(emptyPortfolio(), { ...emptyPortfolio(), budgets: [{ id: 'budget-2026-11', month: '2026-11', amount: '10000', categoryLimits: { Food: 2500, Bad: -5, Zero: 0 } }] }, T0)
  const b = applyLocalChange(emptyPortfolio(), { ...emptyPortfolio(), budgets: [{ id: 'budget-2026-12', month: '2026-12', amount: 12000 }] }, T0 + 1)
  const merged = mergePortfolios(a, b, T0 + 2)
  assert.deepEqual(merged.budgets.map((x) => x.month), ['2026-12', '2026-11'])
  const nov = merged.budgets.find((x) => x.month === '2026-11')
  assert.equal(nov.amount, 10000)
  assert.deepEqual(nov.categoryLimits, { Food: 2500 })
  // unknown top-level keys from newer clients are kept, not stripped
  assert.equal(normalizePortfolio({ ...emptyPortfolio(), futureThing: { x: 1 } }).futureThing.x, 1)
})

test('a budget carries forward to later months until changed', () => {
  const budgets = [{ month: '2026-09', amount: 8000 }, { month: '2026-11', amount: 10000 }]
  assert.equal(getMonthBudget(budgets, '2026-08'), null)
  assert.equal(getMonthBudget(budgets, '2026-10').amount, 8000)
  assert.equal(getMonthBudget(budgets, '2026-10').inherited, true)
  assert.equal(getMonthBudget(budgets, '2026-11').inherited, false)
  assert.equal(getMonthBudget(budgets, '2027-02').amount, 10000)
})

test('month plan: Rs 10,000 budget, spending, money left and safe-to-spend per day', () => {
  const p = {
    ...emptyPortfolio(),
    budgets: [{ id: 'budget-2026-11', month: '2026-11', amount: 10000, categoryLimits: { Food: 1000, Shopping: 3000 } }],
    expenses: [
      { id: 'e1', date: '2026-11-02', amount: 600, category: 'Food' },
      { id: 'e2', date: '2026-11-05', amount: 700, category: 'Food' },
      { id: 'e3', date: '2026-11-06', amount: 2200, category: 'Travel' },
      { id: 'e4', date: '2026-11-07', amount: 5000, category: 'Transfers' },
      { id: 'e5', date: '2026-10-30', amount: 999, category: 'Food' }
    ],
    income: [{ id: 'i1', date: '2026-11-01', amount: 45000, category: 'Salary' }]
  }
  const plan = computeMonthPlan(p, '2026-11', new Date(2026, 10, 11))
  assert.equal(plan.available, 10000)
  assert.equal(plan.spent, 3500) // transfer and October expense excluded
  assert.equal(plan.transfers, 5000)
  assert.equal(plan.left, 6500)
  assert.equal(plan.daysLeft, 20) // 11th..30th inclusive
  assert.equal(plan.perDay, 325)
  assert.equal(plan.earned, 45000)
  assert.equal(plan.overspent, false)
  const food = plan.categories.find((c) => c.name === 'Food')
  assert.equal(food.spent, 1300)
  assert.equal(food.over, true)
  const shopping = plan.categories.find((c) => c.name === 'Shopping')
  assert.equal(shopping.spent, 0)
  assert.equal(shopping.limit, 3000)
  assert.ok(!plan.categories.some((c) => c.name === 'Transfers'))

  const over = computeMonthPlan({ ...p, expenses: [...p.expenses, { id: 'e6', date: '2026-11-20', amount: 7000, category: 'Shopping' }] }, '2026-11', new Date(2026, 10, 21))
  assert.equal(over.overspent, true)
  assert.equal(over.left, -500)
  assert.equal(over.perDay, 0)
})

test('month plan without a budget uses that month\'s income; past months have no days left', () => {
  const p = { ...emptyPortfolio(), income: [{ id: 'i', date: '2026-10-01', amount: 20000, category: 'Salary' }], expenses: [{ id: 'e', date: '2026-10-03', amount: 500, category: 'Food' }] }
  const plan = computeMonthPlan(p, '2026-10', new Date(2026, 10, 11))
  assert.equal(plan.hasBudget, false)
  assert.equal(plan.available, 20000)
  assert.equal(plan.left, 19500)
  assert.equal(plan.daysLeft, 0)
  assert.equal(shiftMonth('2026-12', 1), '2027-01')
  assert.equal(shiftMonth('2026-01', -1), '2025-12')
  assert.equal(monthKey('2026-03-31'), '2026-03')
})
