/**
 * Portfolio data model + conflict-free sync helpers.
 *
 * SHARED FILE: an identical copy lives at mobile/src/utils/portfolioSync.js.
 * Edit both together (`npm run check:shared` at the repo root verifies they match).
 *
 * Pure functions only (no React, no Firebase, no storage) so they can be unit-tested
 * with `node --test` and reused on web, desktop and mobile.
 *
 * Sync model
 * ----------
 * - Every record in a synced collection carries `updatedAt` (ms) and `createdAt` (ms).
 * - Deleting a record leaves a tombstone in `portfolio.deleted["<collection>:<id>"] = ms`.
 * - mergePortfolios(local, remote) unions both sides record-by-record: the newer
 *   `updatedAt` wins, and a tombstone newer than the record removes it.
 *   So two devices editing different records never overwrite each other, and a
 *   stale device can no longer wipe newer data.
 */

export const SCHEMA_VERSION = 3

// Collections synced record-by-record (with tombstones on delete).
export const RECORD_COLLECTIONS = ['holdings', 'savings', 'expenses', 'income', 'history', 'budgets']
// Activity feed: union by id, newest first, capped. No tombstones (it is just a log).
export const ACTIVITY_LIMIT = 30
export const HISTORY_LIMIT = 60
const TOMBSTONE_TTL_MS = 365 * 24 * 60 * 60 * 1000

export const HOLDING_TYPES = ['Stock', 'Mutual Fund', 'ETF', 'Gold', 'Crypto', 'Other']
export const SAVING_TYPES = ['Savings Account', 'Fixed Deposit', 'Recurring Deposit', 'PPF', 'Other']

// Legacy / mobile spellings -> canonical names
const HOLDING_TYPE_ALIASES = {
  EQUITY: 'Stock',
  STOCK: 'Stock',
  SHARE: 'Stock',
  MF: 'Mutual Fund',
  'MUTUAL FUND': 'Mutual Fund',
  ETF: 'ETF',
  GOLD: 'Gold',
  CRYPTO: 'Crypto',
  OTHER: 'Other'
}
const SAVING_TYPE_ALIASES = {
  FD: 'Fixed Deposit',
  'FIXED DEPOSIT': 'Fixed Deposit',
  SAVINGS: 'Savings Account',
  'SAVINGS ACCOUNT': 'Savings Account',
  SB: 'Savings Account',
  RD: 'Recurring Deposit',
  'RECURRING DEPOSIT': 'Recurring Deposit',
  PPF: 'PPF',
  OTHER: 'Other'
}

// Shared category lists (web + mobile show the same names)
export const EXPENSE_CATEGORIES = [
  'Food',
  'Groceries',
  'Rent',
  'Bills',
  'Travel',
  'Fuel',
  'Shopping',
  'Healthcare',
  'Education',
  'Entertainment',
  'Subscriptions',
  'Personal',
  'Family',
  'EMI / Loans',
  'Investments',
  'Transfers',
  'Other'
]
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Business', 'Interest', 'Dividend', 'Bonus', 'Refund', 'Gift', 'Transfers', 'Other']
export const PAYMENT_METHODS = ['UPI', 'Debit Card', 'Credit Card', 'Cash', 'Bank Transfer', 'Other']

export const DEFAULT_PROFILE = {
  name: '',
  phone: '',
  gender: '',
  dob: '',
  avatar: '',
  currency: 'INR',
  tagline: 'Private Wealth Tracker'
}

export function emptyPortfolio() {
  return {
    schemaVersion: SCHEMA_VERSION,
    holdings: [],
    savings: [],
    expenses: [],
    income: [],
    activities: [],
    history: [],
    budgets: [],
    profile: { ...DEFAULT_PROFILE },
    deleted: {}
  }
}

// ---------------------------------------------------------------------------
// Dates (always LOCAL calendar dates, never UTC — avoids the IST off-by-one)
// ---------------------------------------------------------------------------

const pad = (n) => String(n).padStart(2, '0')

/** 'YYYY-MM-DD' for the given date in the device's local timezone. */
export function toLocalDateString(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date)
  if (isNaN(d.getTime())) return ''
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function todayLocal() {
  return toLocalDateString(new Date())
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/

/** True for a real calendar date in 'YYYY-MM-DD' form. */
export function isValidDateString(value) {
  if (typeof value !== 'string') return false
  const m = DATE_ONLY.exec(value.trim())
  if (!m) return false
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3])
}

/**
 * Parses a date. 'YYYY-MM-DD' is treated as LOCAL midnight (JS would otherwise
 * treat it as UTC midnight). Returns null when invalid.
 */
export function parseLocalDate(value) {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value
  if (typeof value === 'number') {
    const d = new Date(value)
    return isNaN(d.getTime()) ? null : d
  }
  const str = String(value).trim()
  const m = DATE_ONLY.exec(str)
  if (m) {
    const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return isNaN(d.getTime()) ? null : d
  }
  const d = new Date(str)
  return isNaN(d.getTime()) ? null : d
}

/** Adds months, clamping to the last day of the target month (Jan 31 + 1 = Feb 28/29). */
export function addMonths(date, months) {
  const d = parseLocalDate(date)
  if (!d) return null
  const target = new Date(d.getFullYear(), d.getMonth() + Number(months || 0), 1)
  const lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate()
  target.setDate(Math.min(d.getDate(), lastDay))
  return target
}

// ---------------------------------------------------------------------------
// Number + money helpers
// ---------------------------------------------------------------------------

export function toNumber(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback
  const n = typeof value === 'number' ? value : Number(String(value).replace(/[,₹\s]/g, ''))
  return Number.isFinite(n) ? n : fallback
}

/** Rounds to paise to stop float drift (0.1 + 0.2) accumulating in totals. */
export function roundMoney(value) {
  return Math.round(toNumber(value) * 100) / 100
}

// ---------------------------------------------------------------------------
// Deposit maturity
// ---------------------------------------------------------------------------

/**
 * Estimated maturity value of a lump-sum deposit.
 * - Fixed Deposit: quarterly compounding, A = P(1 + r/400)^(4t)
 * - PPF (balance, no further deposits): annual compounding, A = P(1 + r/100)^t
 * - Anything else (RD, savings account, ...): null — the lump-sum formula is not valid.
 */
export function estimateMaturity(type, principal, ratePct, startDate, maturityDate) {
  const p = toNumber(principal)
  const r = toNumber(ratePct)
  const start = parseLocalDate(startDate)
  const end = parseLocalDate(maturityDate)
  if (!p || !r || !start || !end || end <= start) return null
  const years = (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24 * 365.25)
  const canonical = canonicalSavingType(type)
  if (canonical === 'Fixed Deposit') return Math.round(p * Math.pow(1 + r / 400, 4 * years))
  if (canonical === 'PPF') return Math.round(p * Math.pow(1 + r / 100, years))
  return null
}

// ---------------------------------------------------------------------------
// Normalisation (makes web + mobile + legacy records look the same)
// ---------------------------------------------------------------------------

export function canonicalHoldingType(type) {
  if (!type) return 'Stock'
  if (HOLDING_TYPES.includes(type)) return type
  return HOLDING_TYPE_ALIASES[String(type).trim().toUpperCase()] || 'Other'
}

export function canonicalSavingType(type) {
  if (!type) return 'Savings Account'
  if (SAVING_TYPES.includes(type)) return type
  return SAVING_TYPE_ALIASES[String(type).trim().toUpperCase()] || 'Other'
}

/** Timestamp (ms) from a number, ISO string, Firestore Timestamp, or 0. */
export function toMillis(value) {
  if (!value) return 0
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0
  if (typeof value.toMillis === 'function') return value.toMillis()
  if (typeof value.seconds === 'number') return value.seconds * 1000
  const t = Date.parse(value)
  return Number.isFinite(t) ? t : 0
}

/** Legacy ids embed Date.now(): '1726700000000-ab12cd', 'exp_1726700000000'. */
function timeFromId(id) {
  const m = /(\d{12,14})/.exec(String(id || ''))
  return m ? Number(m[1]) : 0
}

/** Removes undefined values (Firestore rejects them) — shallow, records are flat. */
function stripUndefined(obj) {
  const out = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v
  }
  return out
}

let idCounter = 0
export function newId() {
  idCounter = (idCounter + 1) % 1296
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${idCounter.toString(36)}`
}

function baseRecord(rec) {
  const id = rec.id !== undefined && rec.id !== null && rec.id !== '' ? String(rec.id) : newId()
  const createdAt = toMillis(rec.createdAt) || timeFromId(id)
  return { ...rec, id, createdAt, updatedAt: toMillis(rec.updatedAt) }
}

function normalizeHolding(rec) {
  const r = baseRecord(rec)
  const buy = toNumber(r.buy)
  return stripUndefined({
    ...r,
    name: String(r.name || '').trim(),
    type: canonicalHoldingType(r.type),
    qty: toNumber(r.qty),
    buy,
    current: toNumber(r.current ?? r.cmp, buy)
  })
}

function normalizeSaving(rec) {
  const r = baseRecord(rec)
  // Mobile used `maturityDate` + `tenure` (months); web uses `startDate` + `maturity`.
  let maturity = r.maturity || r.maturityDate || null
  let startDate = r.startDate || null
  const tenure = r.tenure !== undefined && r.tenure !== null && r.tenure !== '' ? toNumber(r.tenure) : null
  if (!startDate && maturity && tenure) {
    startDate = toLocalDateString(addMonths(maturity, -tenure)) || null
  }
  if (!maturity && startDate && tenure) {
    maturity = toLocalDateString(addMonths(startDate, tenure)) || null
  }
  const { maturityDate, cmp, ...rest } = r
  return stripUndefined({
    ...rest,
    name: String(r.name || '').trim(),
    type: canonicalSavingType(r.type),
    amount: toNumber(r.amount),
    interest: r.interest === null || r.interest === undefined || r.interest === '' ? null : toNumber(r.interest),
    startDate,
    maturity,
    tenure
  })
}

function normalizeCashRecord(rec) {
  const r = baseRecord(rec)
  const date = parseLocalDate(r.date)
  return stripUndefined({
    ...r,
    amount: toNumber(r.amount),
    category: r.category || 'Other',
    date: date ? toLocalDateString(date) : '',
    description: r.description || '',
    notes: r.notes ?? r.note ?? ''
  })
}

function normalizeSnapshot(rec) {
  const r = baseRecord(rec)
  const timestamp = toMillis(r.timestamp) || r.createdAt
  return stripUndefined({
    ...r,
    timestamp,
    day: r.day || (timestamp ? toLocalDateString(new Date(timestamp)) : ''),
    netWorth: toNumber(r.netWorth),
    invested: toNumber(r.invested),
    current: toNumber(r.current),
    savings: toNumber(r.savings)
  })
}

/** Monthly money plan. id is 'budget-YYYY-MM' so both devices edit the same record. */
function normalizeBudget(rec) {
  const month = MONTH_KEY.test(String(rec.month || '')) ? rec.month : String(rec.id || '').replace(/^budget-/, '')
  const r = baseRecord({ ...rec, id: rec.id || `budget-${month}` })
  const limits = {}
  if (r.categoryLimits && typeof r.categoryLimits === 'object') {
    for (const [cat, value] of Object.entries(r.categoryLimits)) {
      const n = toNumber(value)
      if (n > 0) limits[cat] = n
    }
  }
  return stripUndefined({
    ...r,
    month: MONTH_KEY.test(month) ? month : '',
    amount: Math.max(0, toNumber(r.amount)),
    categoryLimits: limits
  })
}

function normalizeActivity(rec) {
  const id = rec.id ? String(rec.id) : newId()
  const timestamp = toMillis(rec.timestamp) || timeFromId(id)
  const { details, time, ...rest } = rec
  return stripUndefined({
    ...rest,
    id,
    timestamp,
    subtitle: rec.subtitle || details || '',
    amount: toNumber(rec.amount),
    positive: rec.positive !== undefined ? Boolean(rec.positive) : !['SELL', 'EXPENSE'].includes(rec.type)
  })
}

const NORMALIZERS = {
  holdings: normalizeHolding,
  savings: normalizeSaving,
  expenses: normalizeCashRecord,
  income: normalizeCashRecord,
  history: normalizeSnapshot,
  budgets: normalizeBudget
}

function asArray(value) {
  return Array.isArray(value) ? value.filter((x) => x && typeof x === 'object') : []
}

/** Accepts anything (local cache, cloud doc, mobile data, a JSON backup) and returns a valid portfolio. */
export function normalizePortfolio(raw) {
  const src = raw && typeof raw === 'object' ? raw : {}
  const out = emptyPortfolio()
  for (const key of RECORD_COLLECTIONS) {
    out[key] = asArray(src[key]).map(NORMALIZERS[key])
  }
  out.activities = asArray(src.activities).map(normalizeActivity)
  const profile = src.profile && typeof src.profile === 'object' ? src.profile : {}
  out.profile = stripUndefined({ ...DEFAULT_PROFILE, ...profile, updatedAt: toMillis(profile.updatedAt) })
  // Forward compatibility: keep top-level sections a newer app version added,
  // so an older build never silently drops them when it syncs.
  for (const [key, value] of Object.entries(src)) {
    if (!(key in out) && value !== undefined && typeof value !== 'function') out[key] = value
  }
  out.deleted = {}
  if (src.deleted && typeof src.deleted === 'object') {
    for (const [key, ts] of Object.entries(src.deleted)) {
      const ms = toMillis(ts)
      if (ms) out.deleted[key] = ms
    }
  }
  return sortPortfolio(out)
}

// ---------------------------------------------------------------------------
// Ordering
// ---------------------------------------------------------------------------

const byCreatedDesc = (a, b) => (b.createdAt || 0) - (a.createdAt || 0)
const byTimestampDesc = (a, b) => (b.timestamp || 0) - (a.timestamp || 0)
const byTimestampAsc = (a, b) => (a.timestamp || 0) - (b.timestamp || 0)

function sortPortfolio(p) {
  return {
    ...p,
    holdings: [...p.holdings].sort(byCreatedDesc),
    savings: [...p.savings].sort(byCreatedDesc),
    expenses: [...p.expenses].sort(byCreatedDesc),
    income: [...p.income].sort(byCreatedDesc),
    history: [...p.history].sort(byTimestampAsc).slice(-HISTORY_LIMIT),
    budgets: [...(p.budgets || [])].filter((b) => b.month).sort((a, b) => (a.month < b.month ? 1 : -1)),
    activities: [...p.activities].sort(byTimestampDesc).slice(0, ACTIVITY_LIMIT)
  }
}

// ---------------------------------------------------------------------------
// Local change tracking
// ---------------------------------------------------------------------------

const tombstoneKey = (collection, id) => `${collection}:${id}`

/**
 * Call on every LOCAL edit with the state before and after.
 * Stamps new/changed records (detected by object identity — React updates
 * always create new objects for changed records) and tombstones removed ones.
 * Edits are merged onto the previous record so fields this client does not
 * know about (e.g. web-only `notes` edited from mobile) are preserved.
 */
export function applyLocalChange(prev, next, now = Date.now()) {
  const before = prev || emptyPortfolio()
  const deleted = { ...(before.deleted || {}), ...(next.deleted || {}) }
  const result = { ...next, schemaVersion: SCHEMA_VERSION }

  for (const key of RECORD_COLLECTIONS) {
    const prevList = before[key] || []
    const nextList = next[key] || []
    if (prevList === nextList) continue
    const prevById = new Map(prevList.map((r) => [String(r.id), r]))
    const seen = new Set()
    result[key] = nextList.map((rec) => {
      const id = rec.id !== undefined && rec.id !== null && rec.id !== '' ? String(rec.id) : newId()
      seen.add(id)
      const old = prevById.get(id)
      if (old === rec) return rec
      delete deleted[tombstoneKey(key, id)]
      const merged = old ? { ...old, ...rec } : rec
      return NORMALIZERS[key]({
        ...merged,
        id,
        createdAt: toMillis(old?.createdAt) || toMillis(rec.createdAt) || now,
        updatedAt: now
      })
    })
    for (const id of prevById.keys()) {
      if (!seen.has(id)) deleted[tombstoneKey(key, id)] = now
    }
  }

  if (next.activities !== before.activities) {
    result.activities = (next.activities || [])
      .map((a) => (a.timestamp ? a : { ...a, timestamp: now }))
      .map(normalizeActivity)
      .slice(0, ACTIVITY_LIMIT)
  }

  if (next.profile !== before.profile) {
    result.profile = { ...DEFAULT_PROFILE, ...(next.profile || {}), updatedAt: now }
  }

  result.deleted = deleted
  return result
}

// ---------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------

function mergeCollection(key, localList, remoteList, deleted) {
  const byId = new Map()
  // remote first, then local overrides only when strictly newer -> ties go to remote
  for (const rec of remoteList || []) byId.set(String(rec.id), rec)
  for (const rec of localList || []) {
    const id = String(rec.id)
    const other = byId.get(id)
    if (!other || toMillis(rec.updatedAt) > toMillis(other.updatedAt)) byId.set(id, rec)
  }
  const out = []
  for (const [id, rec] of byId) {
    const tomb = deleted[tombstoneKey(key, id)]
    if (tomb && tomb >= toMillis(rec.updatedAt)) continue
    out.push(rec)
  }
  return out
}

/**
 * Conflict-free merge of two portfolios. Commutative except for exact
 * `updatedAt` ties, which resolve to `remote`.
 */
export function mergePortfolios(localRaw, remoteRaw, now = Date.now()) {
  const local = normalizePortfolio(localRaw)
  const remote = normalizePortfolio(remoteRaw)

  const deleted = {}
  for (const src of [remote.deleted, local.deleted]) {
    for (const [k, ts] of Object.entries(src)) {
      if (now - ts > TOMBSTONE_TTL_MS) continue
      if (!deleted[k] || ts > deleted[k]) deleted[k] = ts
    }
  }

  const merged = emptyPortfolio()
  for (const key of RECORD_COLLECTIONS) {
    merged[key] = mergeCollection(key, local[key], remote[key], deleted)
  }

  const acts = new Map()
  for (const a of [...remote.activities, ...local.activities]) acts.set(a.id, a)
  merged.activities = [...acts.values()]

  merged.profile = toMillis(local.profile.updatedAt) > toMillis(remote.profile.updatedAt) ? local.profile : remote.profile
  // Unknown (newer-version) top-level sections: keep them, preferring the remote copy
  for (const src of [local, remote]) {
    for (const [key, value] of Object.entries(src)) {
      if (!(key in merged)) merged[key] = value
      else if (src === remote && !(key in emptyPortfolio())) merged[key] = value
    }
  }
  merged.deleted = deleted
  return sortPortfolio(merged)
}

/** Stable fingerprint used to decide whether a push is needed. */
export function portfolioFingerprint(p) {
  const n = normalizePortfolio(p)
  const keyed = (list) => list.map((r) => `${r.id}@${toMillis(r.updatedAt)}`).sort().join(',')
  return [
    ...RECORD_COLLECTIONS.map((k) => `${k}=${keyed(n[k])}`),
    `activities=${n.activities.map((a) => a.id).sort().join(',')}`,
    `profile=${toMillis(n.profile.updatedAt)}`,
    `deleted=${Object.entries(n.deleted).map(([k, v]) => `${k}@${v}`).sort().join(',')}`
  ].join('|')
}

/** Rough JSON size in bytes — Firestore documents are capped at 1 MiB. */
export function estimateSizeBytes(p) {
  try {
    return JSON.stringify(p).length
  } catch {
    return 0
  }
}
export const FIRESTORE_SOFT_LIMIT_BYTES = 900 * 1024

/**
 * Fills an un-edited profile from the account fields captured at signup
 * (users/{uid}.displayName etc.). Once the user edits the profile in-app,
 * the portfolio profile (which carries updatedAt) always wins.
 */
export function profileWithAccountDefaults(profile, account = {}) {
  const p = { ...DEFAULT_PROFILE, ...(profile || {}) }
  if (toMillis(p.updatedAt)) return p
  return {
    ...p,
    name: p.name || account.displayName || '',
    phone: p.phone || account.phone || '',
    gender: p.gender || account.gender || '',
    dob: p.dob || account.dob || '',
    avatar: p.avatar || account.avatar || ''
  }
}

// ---------------------------------------------------------------------------
// Monthly money plan ("I have ₹10,000 this month — where is it going?")
// ---------------------------------------------------------------------------

const MONTH_KEY = /^\d{4}-\d{2}$/

/** 'YYYY-MM' for a date (local time). */
export function monthKey(date = new Date()) {
  const d = parseLocalDate(date) || new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`
}

export function shiftMonth(month, delta) {
  const [y, m] = month.split('-').map(Number)
  const d = new Date(y, m - 1 + delta, 1)
  return monthKey(d)
}

export function monthLabel(month, opts = { month: 'long', year: 'numeric' }) {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-IN', opts)
}

/** Records whose 'YYYY-MM-DD' date falls in the month. */
export function inMonth(items = [], month) {
  return items.filter((it) => typeof it.date === 'string' && it.date.slice(0, 7) === month)
}

/**
 * Budget for a month: the month's own plan, or the latest earlier plan
 * (set it once and it carries forward until changed). Returns null if none.
 */
export function getMonthBudget(budgets = [], month) {
  let best = null
  for (const b of budgets) {
    if (!b.month || b.month > month) continue
    if (!best || b.month > best.month) best = b
  }
  if (!best) return null
  return { ...best, inherited: best.month !== month }
}

const sum = (list) => Math.round(list.reduce((acc, it) => acc + (Number(it.amount) || 0), 0) * 100) / 100

/**
 * Everything the "This month" screens need, computed the same way on web and mobile.
 * - available: the month's budget if set, else the month's income
 * - left = available - spent; perDay = left spread over the remaining days (incl. today)
 */
export function computeMonthPlan(portfolio, month = monthKey(), today = new Date()) {
  const expenses = inMonth(portfolio?.expenses || [], month)
  const income = inMonth(portfolio?.income || [], month)
  const budget = getMonthBudget(portfolio?.budgets || [], month)
  // Moving money between your own accounts is neither spending nor earning
  const isTransfer = (r) => r.category === 'Transfers'
  const spent = sum(expenses.filter((r) => !isTransfer(r)))
  const earned = sum(income.filter((r) => !isTransfer(r)))
  const transfers = sum(expenses.filter(isTransfer))
  const hasBudget = Boolean(budget && budget.amount > 0)
  const available = hasBudget ? budget.amount : earned
  const left = Math.round((available - spent) * 100) / 100

  const [y, m] = month.split('-').map(Number)
  const daysInMonth = new Date(y, m, 0).getDate()
  const current = monthKey(today)
  let daysLeft = 0
  if (month === current) daysLeft = daysInMonth - today.getDate() + 1
  else if (month > current) daysLeft = daysInMonth
  const perDay = daysLeft > 0 && left > 0 ? Math.floor(left / daysLeft) : 0

  // Where the money went, biggest first, with optional per-category limits
  const byCat = new Map()
  for (const e of expenses) {
    if (isTransfer(e)) continue
    const cat = e.category || 'Other'
    byCat.set(cat, (byCat.get(cat) || 0) + (Number(e.amount) || 0))
  }
  const limits = budget?.categoryLimits || {}
  for (const cat of Object.keys(limits)) if (!byCat.has(cat)) byCat.set(cat, 0)
  const categories = [...byCat.entries()]
    .map(([name, value]) => {
      const spentCat = Math.round(value * 100) / 100
      const limit = limits[name] || 0
      return { name, spent: spentCat, limit, over: limit > 0 && spentCat > limit, share: spent > 0 ? spentCat / spent : 0 }
    })
    .sort((a, b) => b.spent - a.spent || b.limit - a.limit)

  return {
    month,
    budget,
    hasBudget,
    available,
    earned,
    spent,
    transfers,
    left,
    usedRatio: available > 0 ? Math.min(spent / available, 1.5) : 0,
    overspent: available > 0 && spent > available,
    daysInMonth,
    daysLeft,
    perDay,
    categories,
    expenses,
    income
  }
}
