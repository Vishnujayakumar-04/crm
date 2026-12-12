import {
  emptyPortfolio,
  normalizePortfolio,
  todayLocal,
  parseLocalDate,
  toLocalDateString
} from './portfolioSync'

const KEYS = {
  theme: 'portfolio-crm-theme',
  // Legacy keys from older builds; removed on logout, never copied into an account.
  legacy: ['portfolio-crm-data', 'portfolio-crm-password']
}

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

export function getDaysRemaining(maturityDate) {
  const target = parseLocalDate(maturityDate)
  if (!target) return null
  const now = new Date()
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((targetDay - nowDay) / (1000 * 60 * 60 * 24))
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
  const known = ['holdings', 'savings', 'expenses', 'income', 'history', 'budgets']
  if (!known.some((k) => Array.isArray(parsed[k]))) {
    throw new Error('This file does not look like a Portfolio CRM backup.')
  }
  const { deleted, ...rest } = parsed
  const data = normalizePortfolio(rest)
  return { ...data, deleted: {} }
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
