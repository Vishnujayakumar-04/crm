/**
 * Bank statement import: CSV / Excel rows -> expense & income records.
 *
 * Indian bank exports (SBI, HDFC, ICICI, Axis, Kotak, ...) differ in column names,
 * date formats and how debits/credits are shown. This module:
 *   1. finds the header row and maps columns (date, description, debit, credit, amount, Dr/Cr, balance)
 *   2. parses day-first dates and Indian-formatted amounts
 *   3. suggests a category (learning from the user's own past categorisation first)
 *   4. fingerprints each row so re-importing the same statement never duplicates entries
 * Pure functions only — unit-tested in statementImport.test.js.
 */
import { toLocalDateString } from './portfolioSync.js'
import { readSpreadsheet } from './spreadsheetReader.js'

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/** RFC-4180-ish CSV parser with delimiter detection (comma, semicolon, tab, pipe). */
export function parseCSV(text) {
  const src = String(text || '').replace(/^﻿/, '')
  const firstLines = src.split(/\r?\n/).slice(0, 15).join('\n')
  const delim = [',', ';', '\t', '|']
    .map((d) => ({ d, n: firstLines.split(d).length }))
    .sort((a, b) => b.n - a.n)[0].d

  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === delim) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.map((r) => r.map((v) => v.trim())).filter((r) => r.some((v) => v !== ''))
}

// ---------------------------------------------------------------------------
// Values
// ---------------------------------------------------------------------------

const MONTHS = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 }

function fullYear(y) {
  const n = Number(y)
  return n < 100 ? 2000 + n : n
}

function validDate(y, m, d) {
  const date = new Date(y, m, d)
  return date.getFullYear() === y && date.getMonth() === m && date.getDate() === d ? date : null
}

/**
 * Parses statement dates. Indian statements are day-first:
 * 05/11/2026, 05-11-26, 05.11.2026, 05-Nov-2026, 5 Nov 2026, 2026-11-05, Excel serials, Date objects.
 * Returns 'YYYY-MM-DD' or null.
 */
export function parseStatementDate(value) {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return isNaN(value.getTime()) ? null : toLocalDateString(value)
  if (typeof value === 'number') {
    // Excel serial date (days since 1899-12-30)
    if (value > 20000 && value < 80000) {
      const ms = Math.round((value - 25569) * 86400 * 1000)
      const d = new Date(ms)
      return toLocalDateString(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
    }
    return null
  }
  const s = String(value).trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?$/i, '')
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(s)
  if (m) {
    const d = validDate(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    return d ? toLocalDateString(d) : null
  }
  m = /^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/.exec(s)
  if (m) {
    const d = validDate(fullYear(m[3]), Number(m[2]) - 1, Number(m[1]))
    return d ? toLocalDateString(d) : null
  }
  m = /^(\d{1,2})[-/. ]([A-Za-z]{3,9})[-/. ,]*(\d{2,4})$/.exec(s)
  if (m) {
    const mon = MONTHS[m[2].slice(0, 4).toLowerCase()] ?? MONTHS[m[2].slice(0, 3).toLowerCase()]
    if (mon === undefined) return null
    const d = validDate(fullYear(m[3]), mon, Number(m[1]))
    return d ? toLocalDateString(d) : null
  }
  m = /^([A-Za-z]{3,9})[ -](\d{1,2}),?[ -](\d{2,4})$/.exec(s)
  if (m) {
    const mon = MONTHS[m[1].slice(0, 3).toLowerCase()]
    if (mon === undefined) return null
    const d = validDate(fullYear(m[3]), mon, Number(m[2]))
    return d ? toLocalDateString(d) : null
  }
  return null
}

/** '1,23,456.78', '₹ 500', '(200.00)', '-50', '1,000.00 Dr', 'INR 20' -> number (NaN if none). */
export function parseAmount(value) {
  if (typeof value === 'number') return value
  if (value === null || value === undefined) return NaN
  let s = String(value).trim()
  if (!s || s === '-' || s === '--') return NaN
  let sign = 1
  if (/^\(.*\)$/.test(s)) {
    sign = -1
    s = s.slice(1, -1)
  }
  if (/dr\.?$/i.test(s)) sign = -1
  s = s.replace(/(cr|dr)\.?$/i, '').replace(/inr|rs\.?|₹/gi, '').replace(/[,\s]/g, '')
  if (s.startsWith('-')) {
    sign = -sign
    s = s.slice(1)
  } else if (s.startsWith('+')) s = s.slice(1)
  if (!/^\d*\.?\d+$/.test(s)) return NaN
  return sign * Number(s)
}

// ---------------------------------------------------------------------------
// Column detection
// ---------------------------------------------------------------------------

const COLUMN_PATTERNS = {
  date: [/^(txn|tran|transaction|value|posting|book)?\.?\s*date$/, /^date$/, /date/],
  description: [/narration/, /description/, /particulars/, /remarks/, /details/, /transaction\s*(info|details)?$/, /merchant/],
  debit: [/withdraw/, /^debit/, /debit\s*amount/, /^dr\.?(\s*amount)?$/, /paid\s*out/, /money\s*out/],
  credit: [/deposit/, /^credit/, /credit\s*amount/, /^cr\.?(\s*amount)?$/, /paid\s*in/, /money\s*in/],
  amount: [/^(transaction\s*)?amount(\s*\(?(inr|rs\.?|₹)\)?)?$/, /^amt/, /amount/],
  drcr: [/^(dr|cr)\s*\/\s*(cr|dr)$/, /^type$/, /transaction\s*type/, /^cr\/dr/, /debit\s*\/\s*credit/],
  balance: [/balance/],
  ref: [/ref/, /cheque/, /chq/, /utr/]
}

function normHeader(h) {
  return String(h || '').toLowerCase().replace(/[^a-z0-9/.() ]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function matchColumns(headerRow) {
  const cols = {}
  const used = new Set()
  const headers = headerRow.map(normHeader)
  // order matters: more specific roles claim columns first
  for (const role of ['date', 'drcr', 'debit', 'credit', 'balance', 'description', 'amount', 'ref']) {
    for (const pattern of COLUMN_PATTERNS[role]) {
      const idx = headers.findIndex((h, i) => !used.has(i) && h && h.length <= 40 && pattern.test(h))
      if (idx >= 0) {
        cols[role] = idx
        used.add(idx)
        break
      }
    }
  }
  return cols
}

/** Finds the header row (statements often start with account details) and maps its columns. */
export function detectColumns(rows) {
  let best = null
  for (let i = 0; i < Math.min(rows.length, 40); i++) {
    const cols = matchColumns(rows[i])
    const hasAmount = cols.amount !== undefined || cols.debit !== undefined || cols.credit !== undefined
    if (cols.date === undefined || !hasAmount) continue
    const score = Object.keys(cols).length
    if (!best || score > best.score) best = { headerIndex: i, columns: cols, score }
  }
  return best ? { headerIndex: best.headerIndex, columns: best.columns } : null
}

// ---------------------------------------------------------------------------
// Categorisation
// ---------------------------------------------------------------------------

const EXPENSE_RULES = [
  ['Food', /swiggy|zomato|domino|pizza|mcdonald|kfc|burger|starbucks|cafe|coffee|restaurant|hotel|eatsure|bakery|chaayos|haldiram|biryani|food/],
  ['Groceries', /bigbasket|blinkit|zepto|instamart|grofers|dmart|d mart|reliance\s*(fresh|smart|retail)|more\s*retail|spencer|jiomart|grocer|supermarket|kirana|nature.?s basket|milkbasket|country\s*delight/],
  ['Travel', /uber|ola|rapido|irctc|redbus|makemytrip|goibibo|indigo|air\s*india|vistara|akasa|spicejet|metro|cleartrip|yatra|ixigo|fastag|toll|parking|taxi|cab/],
  ['Fuel', /petrol|diesel|fuel|hpcl|bpcl|iocl|indian\s*oil|bharat\s*petroleum|hindustan\s*petroleum|shell|nayara|filling\s*st/],
  ['Shopping', /amazon|flipkart|myntra|ajio|meesho|nykaa|tata\s*cliq|croma|reliance\s*digital|decathlon|ikea|lifestyle|westside|pantaloons|max\s*fashion|shoppers\s*stop|snapdeal|lenskart/],
  ['Bills', /electricity|bescom|tneb|tangedco|msedcl|bses|tata\s*power|adani\s*electric|water\s*bill|gas\s*bill|indane|hp\s*gas|bharat\s*gas|airtel|jio|vodafone|vi\s|bsnl|act\s*fibernet|broadband|recharge|dth|tata\s*play|postpaid|prepaid|bill\s*pay|billdesk|bbps/],
  ['Subscriptions', /netflix|prime\s*video|amazon\s*prime|hotstar|disney|spotify|youtube|apple\.com|itunes|google\s*(play|one|storage)|sonyliv|zee5|jiocinema|audible|linkedin|chatgpt|openai|microsoft|adobe|notion/],
  ['Healthcare', /pharma|pharmacy|apollo|medplus|1mg|netmeds|pharmeasy|hospital|clinic|diagnostic|lab|doctor|medical|dental|practo|health/],
  ['Education', /school|college|university|tuition|course|udemy|coursera|byju|unacademy|exam\s*fee|books?\b/],
  ['Entertainment', /bookmyshow|pvr|inox|cinema|movie|gaming|steam|playstation|concert|event/],
  ['Rent', /\brent\b|house\s*rent|nobroker|landlord|pg\s*rent|maintenance|society/],
  ['EMI / Loans', /\bemi\b|loan|bajaj\s*fin|home\s*credit|credit\s*card\s*(bill|payment)|cc\s*payment|card\s*payment|repayment/],
  ['Investments', /zerodha|groww|upstox|angel\s*one|kuvera|coin\b|sip\b|mutual\s*fund|nps|ppf|indian\s*clearing|iccl|nsdl|cdsl|smallcase|paytm\s*money/],
  ['Personal', /salon|spa|parlour|gym|fitness|cult\.?fit|grooming|barber/],
  ['Transfers', /self\s*transfer|own\s*account|to\s*self|imps.*self|neft.*self|atm|cash\s*withdrawal|cwdr|\bnwd\b/]
]

const INCOME_RULES = [
  ['Salary', /salary|\bsal\b|payroll|wages/],
  ['Interest', /interest|int\.?\s*pd|int\s*cr|sb\s*int|\bint\b/],
  ['Dividend', /dividend|\bdiv\b|ach\s*cr.*div/],
  ['Refund', /refund|reversal|cashback|chargeback|reversed/],
  ['Freelance', /freelance|upwork|fiverr|invoice|consult/],
  ['Transfers', /self\s*transfer|own\s*account|from\s*self|cash\s*deposit|cdm/]
]

/** Short, stable key for "the same merchant" (used for learning and dedupe). */
export function merchantKey(description) {
  const words = String(description || '')
    .toLowerCase()
    .replace(/\b(upi|imps|neft|rtgs|pos|ecom|ach|nach|txn|ref|vpa|paytm|ybl|okaxis|okhdfcbank|okicici|oksbi|ibl|axl|apl)\b/g, ' ')
    .replace(/[0-9]+/g, ' ')
    .replace(/[^a-z ]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2)
  return words.slice(0, 3).join(' ')
}

/** Builds merchantKey -> category from the user's existing records (their choices win over rules). */
export function learnCategories(expenses = [], income = []) {
  const map = new Map()
  for (const [type, list] of [['expense', expenses], ['income', income]]) {
    for (const r of list) {
      const key = r.merchant || merchantKey(r.description)
      if (key && r.category && r.category !== 'Other') map.set(`${type}:${key}`, r.category)
    }
  }
  return map
}

export function suggestCategory(description, type, learned) {
  const key = merchantKey(description)
  if (key && learned?.has(`${type}:${key}`)) return learned.get(`${type}:${key}`)
  const text = String(description || '').toLowerCase()
  for (const [cat, re] of type === 'income' ? INCOME_RULES : EXPENSE_RULES) {
    if (re.test(text)) return cat
  }
  return 'Other'
}

/** Cleans bank narration into something readable: 'UPI/123456/SWIGGY/swiggy@icici' -> 'Swiggy'. */
export function cleanDescription(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim()
  if (!s) return ''
  // UPI/IMPS narrations: 'UPI/123/SWIGGY/x@ybl' (SBI, ICICI) or 'UPI-SWIGGY-x@icici-...' (HDFC)
  const sep = /^(upi|imps|neft|rtgs|pos|ach|nach)-/i.test(s) ? /[-/|]/ : /[/|]/
  const parts = s.split(sep).map((p) => p.trim()).filter(Boolean)
  if (parts.length > 2 && /^(upi|imps|neft|rtgs|pos|ach|nach)/i.test(parts[0])) {
    const candidate = parts.find((p, i) => i > 0 && /[a-z]{3,}/i.test(p) && !/@/.test(p) && !/^(upi|p2[mp]|dr|cr|payment|pay)$/i.test(p))
    if (candidate) return titleCase(candidate.slice(0, 40))
  }
  return s.length > 60 ? `${s.slice(0, 57)}…` : s
}

function titleCase(s) {
  return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase())
}

/** Stable fingerprint for duplicate detection across imports. */
export function importFingerprint(date, amount, description, type) {
  const desc = String(description || '').toLowerCase().replace(/[^a-z0-9]+/g, '')
  return `${type}|${date}|${Math.round(Math.abs(amount) * 100)}|${desc.slice(0, 40)}`
}

// ---------------------------------------------------------------------------
// Main entry
// ---------------------------------------------------------------------------

/**
 * Converts statement rows into reviewable transactions.
 * @param rows     array of arrays (from parseCSV or an Excel sheet)
 * @param options  { existing: { expenses, income }, account }
 * @returns { columns, transactions:[{ key, include, type, date, amount, description, rawDescription, category, duplicate, balance }], skipped, error }
 */
export function parseStatementRows(rows, options = {}) {
  const detected = detectColumns(rows)
  if (!detected) {
    return { error: 'Could not find the Date and Amount columns. Export the statement as Excel or CSV from net banking and try again.', transactions: [], skipped: 0 }
  }
  const { headerIndex, columns: c } = detected
  const existing = options.existing || {}
  const learned = learnCategories(existing.expenses, existing.income)
  const known = new Set()
  for (const [type, list] of [['expense', existing.expenses || []], ['income', existing.income || []]]) {
    for (const r of list) {
      if (r.importRef) known.add(r.importRef)
    }
  }

  // Manually-entered records: same type, day and amount probably means "already added by hand".
  const manual = new Map()
  for (const [type, list] of [['expense', existing.expenses || []], ['income', existing.income || []]]) {
    for (const r of list) {
      if (r.source === 'import') continue
      const k = `${type}|${r.date}|${Math.round(Number(r.amount) * 100)}`
      manual.set(k, (manual.get(k) || 0) + 1)
    }
  }
  const signedAmounts =
    c.amount !== undefined &&
    c.debit === undefined &&
    c.credit === undefined &&
    rows.slice(headerIndex + 1).some((r) => parseAmount(r[c.amount]) < 0)

  const transactions = []
  const seenInFile = new Map()
  let skipped = 0
  for (let i = headerIndex + 1; i < rows.length; i++) {
    const row = rows[i]
    const date = parseStatementDate(row[c.date])
    if (!date) {
      skipped += row.some((v) => String(v).trim()) ? 1 : 0
      continue
    }
    let amount = NaN
    let type = null
    const debit = c.debit !== undefined ? parseAmount(row[c.debit]) : NaN
    const credit = c.credit !== undefined ? parseAmount(row[c.credit]) : NaN
    if (Math.abs(debit) > 0) {
      amount = Math.abs(debit)
      type = 'expense'
    } else if (Math.abs(credit) > 0) {
      amount = Math.abs(credit)
      type = 'income'
    } else if (c.amount !== undefined) {
      const cell = String(row[c.amount] ?? '')
      const raw = parseAmount(row[c.amount])
      if (Number.isFinite(raw) && raw !== 0) {
        amount = Math.abs(raw)
        const flag = c.drcr !== undefined ? String(row[c.drcr] || '').trim().toLowerCase() : ''
        if (/^(cr|credit|c|deposit)\b/.test(flag) || /cr\.?$/i.test(cell)) type = 'income'
        else if (/^(dr|debit|d|withdraw)/.test(flag) || raw < 0) type = 'expense'
        // Unsigned amounts with no Dr/Cr marker: card statements list spends as positive numbers,
        // account statements use a minus sign for money out.
        else type = signedAmounts ? 'income' : 'expense'
      }
    }
    if (!type || !Number.isFinite(amount) || amount <= 0) {
      skipped++
      continue
    }
    amount = Math.round(amount * 100) / 100
    const rawDescription = c.description !== undefined ? String(row[c.description] || '').trim() : ''
    const description = cleanDescription(rawDescription) || (type === 'income' ? 'Money received' : 'Payment')
    let fingerprint = importFingerprint(date, amount, rawDescription, type)
    // identical rows inside one statement (two ₹20 teas on one day) are both real
    const n = (seenInFile.get(fingerprint) || 0) + 1
    seenInFile.set(fingerprint, n)
    if (n > 1) fingerprint = `${fingerprint}#${n}`
    const duplicate = known.has(fingerprint)
    let possibleDuplicate = false
    if (!duplicate) {
      const mk = `${type}|${date}|${Math.round(amount * 100)}`
      if (manual.get(mk) > 0) {
        possibleDuplicate = true
        manual.set(mk, manual.get(mk) - 1)
      }
    }
    const balance = c.balance !== undefined ? parseAmount(row[c.balance]) : NaN

    transactions.push({
      key: `${i}`,
      include: !duplicate && !possibleDuplicate,
      duplicate,
      possibleDuplicate,
      type,
      date,
      amount,
      description,
      rawDescription,
      category: suggestCategory(rawDescription, type, learned),
      balance: Number.isFinite(balance) ? balance : null,
      importRef: fingerprint
    })
  }
  transactions.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
  return { columns: c, headerIndex, transactions, skipped, error: transactions.length ? null : 'No transactions found in this file.' }
}

/** Turns reviewed transactions into expense/income records ready for the portfolio. */
export function toRecords(transactions, { account = '', newId }) {
  const expenses = []
  const income = []
  for (const t of transactions) {
    if (!t.include) continue
    const base = {
      id: newId(),
      date: t.date,
      amount: t.amount,
      category: t.category,
      description: t.description,
      merchant: merchantKey(t.rawDescription) || undefined,
      notes: '',
      source: 'import',
      importRef: t.importRef,
      account
    }
    if (t.type === 'expense') expenses.push({ ...base, paymentMethod: guessPaymentMethod(t.rawDescription) })
    else income.push(base)
  }
  return { expenses, income }
}

function guessPaymentMethod(raw) {
  const s = String(raw || '').toLowerCase()
  if (/upi/.test(s)) return 'UPI'
  if (/atm|cash/.test(s)) return 'Cash'
  if (/pos|card|ecom/.test(s)) return 'Debit Card'
  if (/neft|imps|rtgs|ach|nach|transfer/.test(s)) return 'Bank Transfer'
  return 'Other'
}

// ---------------------------------------------------------------------------
// Files (browser only)
// ---------------------------------------------------------------------------

export const ACCEPTED_STATEMENT_TYPES = '.csv,.xls,.xlsx,.txt,.pdf'

/** Reads a CSV / XLS / XLSX statement file into rows. Excel support is loaded on demand. */
export async function readStatementFile(file) {
  const name = String(file?.name || '').toLowerCase()
  if (name.endsWith('.pdf')) {
    throw new Error('PDF statements cannot be read. In net banking, download the statement as Excel (XLS/XLSX) or CSV instead.')
  }
  if (name.endsWith('.csv') || name.endsWith('.txt')) return parseCSV(await file.text())
  const sheets = await readSpreadsheet(await file.arrayBuffer(), parseCSV)
  return sheets.find((rows) => detectColumns(rows)) || sheets[0] || []
}
