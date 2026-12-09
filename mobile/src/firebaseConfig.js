import { initializeApp, getApps, getApp } from 'firebase/app'
import {
  initializeAuth,
  getReactNativePersistence,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  updateProfile
} from 'firebase/auth'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  getFirestore,
  initializeFirestore,
  doc,
  getDoc,
  setDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from 'firebase/firestore'
import {
  mergePortfolios,
  normalizePortfolio,
  portfolioFingerprint,
  estimateSizeBytes,
  FIRESTORE_SOFT_LIMIT_BYTES,
  SCHEMA_VERSION
} from './utils/portfolioSync'

const firebaseConfig = {
  apiKey: "AIzaSyCklW75pWdpTOaxiVIz8OFRNR7EaaUuD14",
  authDomain: "vishnucrm-90dcc.firebaseapp.com",
  projectId: "vishnucrm-90dcc",
  storageBucket: "vishnucrm-90dcc.firebasestorage.app",
  messagingSenderId: "231097803577",
  appId: "1:231097803577:web:3915b51f22046dc1aabee8"
}

// Initialize Firebase App singleton
const alreadyInitialized = getApps().length > 0
const app = alreadyInitialized ? getApp() : initializeApp(firebaseConfig)

// Initialize Auth with AsyncStorage persistence for React Native
let auth
try {
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage)
  })
} catch {
  // If already initialized in hot-reload
  const { getAuth } = require('firebase/auth')
  auth = getAuth(app)
}

// ignoreUndefinedProperties: a stray `undefined` field must never block a sync
const db = alreadyInitialized ? getFirestore(app) : initializeFirestore(app, { ignoreUndefinedProperties: true })

export { auth, db }

export async function loginMobile(email, password) {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password)
  return cred.user
}

export async function signupMobile(email, password, displayName, profileDetails = {}) {
  const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
  if (displayName && cred.user) {
    try {
      await updateProfile(cred.user, { displayName })
    } catch {}
  }
  if (cred.user) {
    try {
      const userDocRef = doc(db, 'users', cred.user.uid)
      await setDoc(userDocRef, {
        uid: cred.user.uid,
        email: cred.user.email,
        displayName: displayName || '',
        phone: profileDetails.phone || '',
        gender: profileDetails.gender || '',
        dob: profileDetails.dob || '',
        createdAt: serverTimestamp()
      }, { merge: true })
    } catch (e) {
      console.warn('Could not save mobile user profile:', e)
    }
  }
  return cred.user
}

export async function logoutMobile() {
  await signOut(auth)
}

export function onMobileAuthChange(callback) {
  return onAuthStateChanged(auth, callback)
}

export async function sendMobilePasswordReset(email) {
  return sendPasswordResetEmail(auth, email.trim())
}

export async function updateAccountDisplayName(name) {
  if (!auth?.currentUser || !name) return
  try {
    await updateProfile(auth.currentUser, { displayName: name })
  } catch (err) {
    console.warn('Could not update account display name:', err)
  }
}

// ---------------------------------------------------------------------------
// Portfolio cloud sync (users/{uid}.portfolio) — same format and rules as web
// ---------------------------------------------------------------------------

export class PortfolioTooLargeError extends Error {
  constructor(bytes) {
    super(`Portfolio is ${Math.round(bytes / 1024)} KB — close to Firestore's 1 MB document limit.`)
    this.name = 'PortfolioTooLargeError'
    this.bytes = bytes
  }
}

function accountFields(docData = {}) {
  return {
    displayName: docData.displayName || '',
    phone: docData.phone || '',
    gender: docData.gender || '',
    dob: docData.dob || '',
    avatar: docData.avatar || ''
  }
}

async function readLegacyPortfolio(userId) {
  try {
    const subSnap = await getDoc(doc(db, 'users', userId, 'portfolio', 'data'))
    return subSnap.exists() ? subSnap.data() : null
  } catch {
    return null
  }
}

/** Live subscription; onData({ portfolio, account }) on first load and every remote change. */
export function subscribeToPortfolio(userId, onData, onError) {
  if (!userId) return () => {}
  let legacyChecked = false
  return onSnapshot(
    doc(db, 'users', userId),
    async (snapshot) => {
      const data = snapshot.exists() ? snapshot.data() : {}
      let raw = data.portfolio || null
      if (!raw && !legacyChecked) {
        legacyChecked = true
        raw = await readLegacyPortfolio(userId)
      }
      onData({ portfolio: raw ? normalizePortfolio(raw) : null, account: accountFields(data) })
    },
    (err) => {
      console.warn('Firestore listener error:', err?.message)
      onError?.(err)
    }
  )
}

/** Merge-safe push inside a transaction. Never overwrites newer cloud data. Returns merged portfolio. */
export async function pushPortfolio(userId, localPortfolio) {
  if (!userId || !localPortfolio) return localPortfolio
  const ref = doc(db, 'users', userId)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const cloudRaw = snap.exists() ? snap.data().portfolio : null
    const cloud = cloudRaw ? normalizePortfolio(cloudRaw) : null
    const merged = cloud ? mergePortfolios(localPortfolio, cloud) : normalizePortfolio(localPortfolio)
    if (cloud && portfolioFingerprint(cloud) === portfolioFingerprint(merged)) return merged
    const size = estimateSizeBytes(merged)
    if (size > FIRESTORE_SOFT_LIMIT_BYTES) throw new PortfolioTooLargeError(size)
    tx.set(ref, { portfolio: merged, schemaVersion: SCHEMA_VERSION, updatedAt: serverTimestamp() }, { mergeFields: ['portfolio', 'schemaVersion', 'updatedAt'] })
    return merged
  })
}
