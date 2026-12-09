import {
  HOLDING_TYPES,
  SAVING_TYPES,
  DEFAULT_PROFILE,
  emptyPortfolio,
  normalizePortfolio,
  newId as sharedNewId,
  todayLocal,
  parseLocalDate,
  toLocalDateString,
  addMonths,
  estimateMaturity
} from './portfolioSync'

const KEYS = {
  theme: 'portfolio-crm-theme',
  // Legacy keys from older builds; removed on logout, never copied into an account.
  legacy: ['portfolio-crm-data', 'portfolio-crm-password']
}

export const holdingTypes = HOLDING_TYPES
export const savingTypes = SAVING_TYPES

export const defaultExpenseCategories = [
  'Food',
  'Rent',
  'Travel',
  'Shopping',
  'Bills',
  'Healthcare',
  'Education',
  'Entertainment',
  'Personal',
  'Family',
  'EMI / Loans',
  'Other'
]
export const defaultIncomeCategories = [
  'Salary',
  'Freelance',
  'Interest',
  'Dividend',
  'Bonus',
  'Other'
]

export const paymentMethods = [
  'Cash',
  'UPI',
  'Debit Card',
  'Credit Card',
  'Bank Transfer',
  'Other'
]

export const categoryColors = {
  Food: '#f97316',
  Rent: '#ef4444',
  Travel: '#3b82f6',
  Shopping: '#ec4899',
  Bills: '#eab308',
  Healthcare: '#10b981',
  Education: '#8b5cf6',
  Entertainment: '#06b6d4',
  Personal: '#f59e0b',
  Family: '#14b8a6',
  'EMI / Loans': '#6366f1',
  Other: '#64748b'
}

export const initialProfile = DEFAULT_PROFILE
export { todayLocal, parseLocalDate, toLocalDateString }

export function getDataKey(userId) {
  return `portfolio-crm-data-${userId}`
}

/**
 * Removes this device's cached copy of a user's portfolio (cloud copy is untouched).
 * Called on logout so finance data does not linger on shared machines.
 */
export function clearLocalUserData(userId) {
  try {
    if (userId) {
      localStorage.removeItem(getDataKey(userId))
      localStorage.removeItem(`${getDataKey(userId)}-dirty`)
    }
    KEYS.legacy.forEach((k) => localStorage.removeItem(k))
    sessionStorage.clear()
  } catch {
    // storage unavailable — nothing to clear
  }
}

// Kept for the "Delete local data" action in Profile.
export const clearAllData = clearLocalUserData

/**
 * Loads the cached portfolio for a user. Never reads another account's data.
 */
export function loadUserData(userId) {
  if (!userId) return emptyPortfolio()
  try {
    const raw = localStorage.getItem(getDataKey(userId))
    return raw ? normalizePortfolio(JSON.parse(raw)) : emptyPortfolio()
  } catch {
    return emptyPortfolio()
  }
}

export function saveUserData(userId, data) {
  if (!userId) return
  try {
    localStorage.setItem(getDataKey(userId), JSON.stringify(data))
  } catch (err) {
    console.error('Failed to save data to localStorage', err)
  }
}

/** Persisted "has local changes not yet pushed to the cloud" flag (survives reloads). */
export function isLocalDirty(userId) {
  try {
    return Boolean(userId) && localStorage.getItem(`${getDataKey(userId)}-dirty`) === '1'
  } catch {
    return false
  }
}

export function setLocalDirty(userId, dirty) {
  if (!userId) return
  try {
    if (dirty) localStorage.setItem(`${getDataKey(userId)}-dirty`, '1')
    else localStorage.removeItem(`${getDataKey(userId)}-dirty`)
  } catch {
    // ignore
  }
}

export function getTheme() {
  try {
    return localStorage.getItem(KEYS.theme)
  } catch {
    return null
  }
}

export function saveTheme(theme) {
  try {
    localStorage.setItem(KEYS.theme, theme)
  } catch {
    // ignore
  }
}

export function fmtINR(value, options = {}) {
  const num = Number(value || 0)
  if (options.compact) {
    const abs = Math.abs(num)
    if (abs >= 10000000) return `₹${(num / 10000000).toFixed(2)} Cr`
    if (abs >= 100000) return `₹${(num / 100000).toFixed(2)} L`
    if (abs >= 1000) return `₹${(num / 1000).toFixed(1)} K`
  }
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: options.decimals !== undefined ? options.decimals : 0,
    maximumFractionDigits: options.decimals !== undefined ? options.decimals : 2
  })}`
}

export const newId = sharedNewId

/**
 * Estimated maturity value for a deposit. Type-aware: FD compounds quarterly,
 * PPF annually; returns null for types where a lump-sum estimate is not valid (RD, savings).
 */
export function calculateMaturity(principal, rate, startDate, maturityDate, type = 'Fixed Deposit') {
  return estimateMaturity(type, principal, rate, startDate || todayLocal(), maturityDate)
}

/**
 * Returns number of days remaining until maturity (local calendar days)
 */
export function getDaysRemaining(maturityDate) {
  const target = parseLocalDate(maturityDate)
  if (!target) return null
  const now = new Date()
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((targetDay - nowDay) / (1000 * 60 * 60 * 24))
}

/**
 * Records an activity into the activities log
 */
export function createActivityRecord(type, title, subtitle, amount = 0, status = 'Added', positive = true) {
  const now = new Date()
  const timeStr = now.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true })
  const dateStr = now.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
  return {
    id: newId(),
    timestamp: now.getTime(),
    type,
    title,
    subtitle: subtitle ? `${subtitle} · ${dateStr}, ${timeStr}` : `${dateStr}, ${timeStr}`,
    amount: Number(amount || 0),
    status,
    positive
  }
}

/**
 * Export portfolio data as a JSON file
 */
export function exportDataAsJSON(data) {
  const { deleted, ...exportable } = data
  const jsonStr = JSON.stringify({ app: 'Portfolio CRM', exportedAt: new Date().toISOString(), ...exportable }, null, 2)
  const blob = new Blob([jsonStr], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `portfolio-crm-backup-${todayLocal()}.json`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

/**
 * Parses and validates an imported JSON backup. Every record is normalised
 * (numbers coerced, types canonicalised, invalid dates blanked), so a bad file
 * cannot corrupt totals (e.g. string amounts concatenating instead of adding).
 */
export function parseImportedJSON(jsonString) {
  let parsed
  try {
    parsed = JSON.parse(jsonString)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup format.')
  }
  const known = ['holdings', 'savings', 'expenses', 'income', 'history']
  if (!known.some((k) => Array.isArray(parsed[k]))) {
    throw new Error('This file does not look like a Portfolio CRM backup.')
  }
  const { deleted, ...rest } = parsed
  const data = normalizePortfolio(rest)
  return { ...data, deleted: {} }
}

/**
 * Calculates start and end timestamps for a given financial period filter
 */
export function getDateRangeForPeriod(period = 'This Month', customRange = {}) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let start = today
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

  switch (period) {
    case 'this-month':
    case 'This Month':
      start = new Date(now.getFullYear(), now.getMonth(), 1)
      break
    case 'last-month':
    case 'Last Month':
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
      end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)
      break
    case '3-months':
    case '3 Months':
      start = addMonths(today, -3)
      break
    case '6-months':
    case '6 Months':
      start = addMonths(today, -6)
      break
    case 'this-year':
    case 'This Year':
      start = new Date(now.getFullYear(), 0, 1)
      break
    case 'custom':
    case 'Custom Range': {
      const s = parseLocalDate(customRange.start)
      const e = parseLocalDate(customRange.end)
      if (s) start = s
      if (e) end = new Date(e.getFullYear(), e.getMonth(), e.getDate(), 23, 59, 59, 999)
      break
    }
    case 'all':
    case 'All':
    default:
      start = new Date(2000, 0, 1)
      end = new Date(2100, 0, 1)
      break
  }
  return { start, end }
}

/**
 * Filter items by their date property against a chosen period
 */
export function filterByPeriod(items = [], period = 'This Month', customRange = {}) {
  const { start, end } = getDateRangeForPeriod(period, customRange)
  return items.filter((item) => {
    const itemDate = parseLocalDate(item.date)
    if (!itemDate) return false
    return itemDate >= start && itemDate <= end
  })
}

/**
 * Computes Cash Flow Summary (Income, Expenses, Remaining Balance, Savings Rate)
 */
export function computeCashFlowSummary(income = [], expenses = [], period = 'This Month', customRange = {}) {
  const filteredIncome = filterByPeriod(income, period, customRange)
  const filteredExpenses = filterByPeriod(expenses, period, customRange)

  const totalIncome = Math.round(filteredIncome.reduce((acc, item) => acc + (Number(item.amount) || 0), 0) * 100) / 100
  const totalExpenses = Math.round(filteredExpenses.reduce((acc, item) => acc + (Number(item.amount) || 0), 0) * 100) / 100
  const remainingBalance = totalIncome - totalExpenses
  const savingsRate = totalIncome > 0 ? Math.max(0, (remainingBalance / totalIncome) * 100) : 0

  return {
    totalIncome,
    totalExpenses,
    remainingBalance,
    savingsRate,
    filteredIncome,
    filteredExpenses
  }
}

/**
 * Single source of truth for portfolio totals (was duplicated in 5 places).
 */
export function computePortfolioSummary(holdings = [], savings = []) {
  let invested = 0
  let current = 0
  for (const h of holdings) {
    const qty = Number(h.qty) || 0
    const buy = Number(h.buy) || 0
    const cur = Number(h.current) || buy
    invested += qty * buy
    current += qty * cur
  }
  const savingsTotal = savings.reduce((sum, s) => sum + (Number(s.amount) || 0), 0)
  invested = Math.round(invested * 100) / 100
  current = Math.round(current * 100) / 100
  const gain = current - invested
  const gainPercent = invested > 0 ? (gain / invested) * 100 : 0
  return {
    netWorth: current + savingsTotal,
    invested,
    current,
    savings: Math.round(savingsTotal * 100) / 100,
    gain,
    gainPercent
  }
}
