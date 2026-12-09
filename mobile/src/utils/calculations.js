// Financial calculations for Portfolio CRM Mobile.
// Built on the shared data model (portfolioSync.js) so numbers match the web app.
import {
  canonicalSavingType,
  estimateMaturity,
  parseLocalDate,
  addMonths,
  toLocalDateString,
  todayLocal,
  isValidDateString
} from './portfolioSync'

export { todayLocal, isValidDateString, toLocalDateString }

export function fmtINR(val, decimals = 0) {
  const num = Number(val)
  if (!Number.isFinite(num)) return '₹0'
  return '₹' + num.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(decimals, 2) })
}

export function fmtPercent(val) {
  if (val === null || val === undefined || isNaN(val)) return '0.0%'
  const sign = val > 0 ? '+' : ''
  return `${sign}${val.toFixed(2)}%`
}

export const isFixedDeposit = (s) => canonicalSavingType(s?.type) === 'Fixed Deposit'

/**
 * FD maturity from principal, rate and tenure in months (quarterly compounding).
 * Used by the add/edit form preview.
 */
export function calcFDMaturity(principal, rate, tenureMonths) {
  const P = parseFloat(principal) || 0
  const r = parseFloat(rate) || 0
  const m = parseFloat(tenureMonths) || 12
  if (P <= 0) return 0
  if (r <= 0) return P
  return Math.round(P * Math.pow(1 + r / 400, 4 * (m / 12)))
}

/** Maturity value of a saved deposit record (same rules as web; null when not applicable). */
export function savingMaturityValue(s) {
  return estimateMaturity(s.type, s.amount, s.interest, s.startDate || todayLocal(), s.maturity)
}

export function getDaysRemaining(maturityDate) {
  const mat = parseLocalDate(maturityDate)
  if (!mat) return null
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  mat.setHours(0, 0, 0, 0)
  return Math.round((mat.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
}

/** Maturity date string from a start date + tenure in months. */
export function maturityFromTenure(startDate, tenureMonths) {
  const d = addMonths(startDate || todayLocal(), parseFloat(tenureMonths) || 0)
  return d ? toLocalDateString(d) : null
}

export function computePortfolioSummary(holdings = [], savings = []) {
  let investedHoldings = 0
  let currentHoldings = 0

  holdings.forEach((h) => {
    const qty = parseFloat(h.qty) || 0
    const buy = parseFloat(h.buy) || 0
    const curr = parseFloat(h.current) || buy
    investedHoldings += qty * buy
    currentHoldings += qty * curr
  })

  let savingsAccountsTotal = 0
  let fdsPrincipalTotal = 0
  let fdsMaturityTotal = 0

  savings.forEach((s) => {
    const amount = parseFloat(s.amount) || 0
    if (isFixedDeposit(s)) {
      fdsPrincipalTotal += amount
      fdsMaturityTotal += savingMaturityValue(s) || amount
    } else {
      savingsAccountsTotal += amount
    }
  })

  investedHoldings = Math.round(investedHoldings * 100) / 100
  currentHoldings = Math.round(currentHoldings * 100) / 100
  const totalSavings = savingsAccountsTotal + fdsPrincipalTotal
  const totalNetWorth = currentHoldings + totalSavings
  const totalInvested = investedHoldings + totalSavings
  const totalPnl = currentHoldings - investedHoldings
  const pnlPercent = investedHoldings > 0 ? (totalPnl / investedHoldings) * 100 : 0

  return {
    netWorth: totalNetWorth,
    investedHoldings,
    currentHoldings,
    totalPnl,
    pnlPercent,
    savingsAccountsTotal,
    fdsPrincipalTotal,
    fdsMaturityTotal,
    totalSavings,
    totalInvested
  }
}

/** Period range — identical rules to the web app (periods end today; dates are local). */
function rangeForPeriod(period) {
  const now = new Date()
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  let start = new Date(now.getFullYear(), now.getMonth(), 1)
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)
  if (period === 'Last Month') {
    start = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999)
  } else if (period === '3 Months') {
    start = addMonths(today, -3)
  } else if (period === 'All') {
    start = new Date(2000, 0, 1)
    end = new Date(2100, 0, 1)
  }
  return { start, end }
}

export function computeCashFlowSummary(income = [], expenses = [], period = 'This Month') {
  const { start, end } = rangeForPeriod(period)
  const inRange = (item) => {
    const d = parseLocalDate(item.date)
    return Boolean(d) && d >= start && d <= end
  }

  const filteredIncome = (income || []).filter(inRange)
  const filteredExpenses = (expenses || []).filter(inRange)

  const totalIncome = Math.round(filteredIncome.reduce((s, i) => s + (parseFloat(i.amount) || 0), 0) * 100) / 100
  const totalExpenses = Math.round(filteredExpenses.reduce((s, e) => s + (parseFloat(e.amount) || 0), 0) * 100) / 100
  const remaining = totalIncome - totalExpenses
  const savingsRate = totalIncome > 0 ? Math.max(0, (remaining / totalIncome) * 100) : 0

  return {
    totalIncome,
    totalExpenses,
    remaining,
    savingsRate,
    filteredIncome,
    filteredExpenses
  }
}
