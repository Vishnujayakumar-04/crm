import { normalizePortfolio, parseLocalDate, todayLocal } from './portfolioSync'

// Same rules as frontend/src/utils/storage.js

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

export function getDaysRemaining(maturityDate) {
  const target = parseLocalDate(maturityDate)
  if (!target) return null
  const now = new Date()
  const targetDay = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const nowDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((targetDay - nowDay) / (1000 * 60 * 60 * 24))
}

/** The backup file the web app also writes and reads. */
export function backupJSON(data) {
  const { deleted, ...exportable } = data
  return JSON.stringify({ app: 'Portfolio CRM', exportedAt: new Date().toISOString(), ...exportable }, null, 2)
}

export const backupFileName = () => `portfolio-crm-backup-${todayLocal()}.json`

/** Validates a backup file; every record is normalised so a bad file cannot corrupt totals. */
export function parseImportedJSON(jsonString) {
  let parsed
  try {
    parsed = JSON.parse(jsonString)
  } catch {
    throw new Error('This file is not valid JSON.')
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid backup format.')
  const known = ['holdings', 'savings', 'expenses', 'income', 'history', 'budgets']
  if (!known.some((k) => Array.isArray(parsed[k]))) throw new Error('This file does not look like a Portfolio CRM backup.')
  const { deleted, ...rest } = parsed
  return { ...normalizePortfolio(rest), deleted: {} }
}
