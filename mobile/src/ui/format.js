import { parseLocalDate, toLocalDateString } from '../utils/portfolioSync'

const inr0 = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 })
const inr2 = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * ₹ amount in Indian grouping. Whole rupees stay whole (₹45,000); amounts with paise
 * always show two decimals (₹1,250.50) so a column never mixes ".1" and ".10".
 * { whole } rounds to rupees; { sign } prefixes + / − .
 */
export function money(value, { whole = false, sign = false } = {}) {
  const n = Number(value) || 0
  const abs = Math.abs(n)
  const hasPaise = !whole && Math.round(abs * 100) % 100 !== 0
  const body = hasPaise ? inr2.format(abs) : inr0.format(Math.round(abs))
  const prefix = n < 0 ? '−' : sign && n > 0 ? '+' : ''
  return `${prefix}₹${body}`
}

/** ₹4.5L, ₹1.2Cr, ₹12K — for chart axes and tight spaces. */
export function compactMoney(value) {
  const n = Number(value) || 0
  const abs = Math.abs(n)
  const sign = n < 0 ? '−' : ''
  const trim = (x) => x.toFixed(x >= 100 ? 0 : 1).replace(/\.0$/, '')
  if (abs >= 1e7) return `${sign}₹${trim(abs / 1e7)}Cr`
  if (abs >= 1e5) return `${sign}₹${trim(abs / 1e5)}L`
  if (abs >= 1e3) return `${sign}₹${trim(abs / 1e3)}K`
  return `${sign}₹${Math.round(abs)}`
}

export function percent(value, digits = 1) {
  const n = Number(value) || 0
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(digits)}%`
}

/** 'Today', 'Yesterday', 'Fri, 5 Dec', or 'Fri, 5 Dec 2025' for other years. */
export function dayLabel(dateStr, today = new Date()) {
  const d = parseLocalDate(dateStr)
  if (!d) return 'No date'
  const t = toLocalDateString(today)
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1)
  if (dateStr === t) return 'Today'
  if (dateStr === toLocalDateString(y)) return 'Yesterday'
  const opts = { weekday: 'short', day: 'numeric', month: 'short' }
  if (d.getFullYear() !== today.getFullYear()) opts.year = 'numeric'
  return d.toLocaleDateString('en-IN', opts)
}

/** '5 Dec 2026' */
export function shortDate(dateStr) {
  const d = parseLocalDate(dateStr)
  if (!d) return '—'
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}

export function greeting(date = new Date()) {
  const h = date.getHours()
  if (h < 12) return 'Good morning'
  if (h < 17) return 'Good afternoon'
  return 'Good evening'
}

export function initials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean)
  if (!parts.length) return 'U'
  return (parts[0][0] + (parts[1]?.[0] || '')).toUpperCase()
}

/** Cleans a typed amount: '1,250.5' -> 1250.5, invalid -> NaN */
export function parseMoneyInput(value) {
  const s = String(value ?? '').replace(/[,₹\s]/g, '')
  if (!s) return NaN
  const n = Number(s)
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN
}

/** Groups digits Indian-style while typing: '1234567.5' -> '12,34,567.5' (keeps a trailing '.'). */
export function groupDigits(raw) {
  const s = String(raw ?? '').replace(/[^\d.]/g, '')
  if (!s) return ''
  const [int, ...rest] = s.split('.')
  const dec = rest.length ? `.${rest.join('').slice(0, 2)}` : ''
  const n = int.replace(/^0+(?=\d)/, '')
  const grouped = n.length > 3 ? `${n.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${n.slice(-3)}` : n
  return grouped + dec
}
