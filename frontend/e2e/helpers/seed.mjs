// Seeds the local Firebase emulators with a user + realistic portfolio.
// Used by the e2e tests and for screenshot reviews. Never touches real Firebase.
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile } from 'firebase/auth'
import { initializeFirestore, connectFirestoreEmulator, doc, setDoc, getDoc } from 'firebase/firestore'
import { normalizePortfolio, toLocalDateString, monthKey, shiftMonth } from '../../src/utils/portfolioSync.js'

const config = { apiKey: 'demo-api-key', authDomain: 'demo-crm.firebaseapp.com', projectId: 'demo-crm', appId: '1:000000000000:web:demo' }

async function withApp(fn) {
  const app = initializeApp(config, `seed-${Date.now()}-${Math.random()}`)
  const auth = getAuth(app)
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true })
  const db = initializeFirestore(app, { ignoreUndefinedProperties: true })
  connectFirestoreEmulator(db, '127.0.0.1', 8080)
  try {
    return await fn({ auth, db })
  } finally {
    await deleteApp(app)
  }
}

/** Creates (or signs into) an emulator user and writes the portfolio as the user would. */
export async function seedUser({ email, password = 'test1234', name = 'Test User', portfolio }) {
  return withApp(async ({ auth, db }) => {
    let cred
    try {
      cred = await createUserWithEmailAndPassword(auth, email, password)
      await updateProfile(cred.user, { displayName: name })
    } catch (err) {
      if (err.code !== 'auth/email-already-in-use') throw err
      cred = await signInWithEmailAndPassword(auth, email, password)
    }
    const uid = cred.user.uid
    const data = { uid, email, displayName: name }
    if (portfolio) data.portfolio = normalizePortfolio(portfolio)
    await setDoc(doc(db, 'users', uid), data, { merge: true })
    return uid
  })
}

/** Reads the cloud portfolio for a user (to assert what actually synced). */
export async function readCloudPortfolio({ email, password = 'test1234' }) {
  return withApp(async ({ auth, db }) => {
    const cred = await signInWithEmailAndPassword(auth, email, password)
    const snap = await getDoc(doc(db, 'users', cred.user.uid))
    return snap.exists() ? snap.data().portfolio || null : null
  })
}

/** A realistic Indian personal-finance portfolio relative to `today`. */
export function samplePortfolio(today = new Date()) {
  const d = (monthOffset, day) => {
    const base = new Date(today.getFullYear(), today.getMonth() + monthOffset, 1)
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
    return toLocalDateString(new Date(base.getFullYear(), base.getMonth(), Math.min(day, last)))
  }
  const thisDay = today.getDate()
  const upTo = (day) => Math.min(day, thisDay) // keep this month's entries in the past
  let n = 0
  const id = (p) => `${p}-${++n}`
  const exp = (m, day, amount, category, description, paymentMethod = 'UPI') => ({
    id: id('e'), date: m === 0 ? d(0, upTo(day)) : d(m, day), amount, category, description, paymentMethod
  })
  const inc = (m, day, amount, category, description) => ({ id: id('i'), date: m === 0 ? d(0, upTo(day)) : d(m, day), amount, category, description })

  const expenses = []
  const income = []
  for (const m of [-2, -1, 0]) {
    income.push(inc(m, 1, 45000, 'Salary', 'Salary credit'))
    expenses.push(
      exp(m, 2, 12000, 'Rent', 'House rent', 'Bank Transfer'),
      exp(m, 3, 349, 'Food', 'Swiggy order'),
      exp(m, 5, 1850, 'Groceries', 'BigBasket monthly'),
      exp(m, 6, 799, 'Bills', 'Airtel postpaid'),
      exp(m, 8, 260, 'Travel', 'Uber ride'),
      exp(m, 10, 1499, 'Shopping', 'Amazon order', 'Credit Card'),
      exp(m, 12, 450, 'Food', 'Zomato dinner'),
      exp(m, 15, 2000, 'Investments', 'SIP - Parag Parikh Flexi Cap', 'Bank Transfer'),
      exp(m, 18, 199, 'Subscriptions', 'Netflix'),
      exp(m, 20, 1200, 'Fuel', 'Petrol')
    )
  }
  income.push(inc(-1, 20, 8000, 'Freelance', 'Logo design project'))

  return {
    holdings: [
      { id: 'h-1', name: 'TCS', ticker: 'TCS', type: 'Stock', qty: 5, buy: 3650, current: 4210, buyDate: d(-8, 10) },
      { id: 'h-2', name: 'NIFTYBEES', ticker: 'NIFTYBEES', type: 'ETF', qty: 120, buy: 236, current: 275.4, buyDate: d(-10, 4) },
      { id: 'h-3', name: 'PARAG PARIKH FLEXI CAP', type: 'Mutual Fund', qty: 410.5, buy: 68.2, current: 79.9, buyDate: d(-12, 15) },
      { id: 'h-4', name: 'HDFC BANK', ticker: 'HDFCBANK', type: 'Stock', qty: 8, buy: 1690, current: 1650, buyDate: d(-5, 2) }
    ],
    savings: [
      { id: 's-1', name: 'SBI Savings', type: 'Savings Account', amount: 38500, interest: 2.7 },
      { id: 's-2', name: 'SBI FD 1Y', type: 'Fixed Deposit', amount: 100000, interest: 7.1, startDate: d(-10, 5), maturity: d(2, 5) },
      { id: 's-3', name: 'PPF', type: 'PPF', amount: 150000, interest: 7.1, startDate: d(-24, 1), maturity: d(156, 1) }
    ],
    expenses,
    income,
    budgets: [{ id: `budget-${monthKey(today)}`, month: monthKey(today), amount: 30000, categoryLimits: { Food: 2500, Shopping: 2000 } }],
    history: [-2, -1, 0].map((m, i) => ({ id: `snap-${i}`, timestamp: new Date(today.getFullYear(), today.getMonth() + m, 1).getTime(), netWorth: 600000 + i * 15000, invested: 380000, current: 420000 + i * 10000, savings: 288500 })),
    profile: { name: 'Test User', updatedAt: Date.now() }
  }
}

export { monthKey, shiftMonth }
