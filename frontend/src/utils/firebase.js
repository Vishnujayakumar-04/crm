import { initializeApp, getApps, getApp } from 'firebase/app'
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  onAuthStateChanged,
  updateProfile,
  sendEmailVerification,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence
} from 'firebase/auth'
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
} from './portfolioSync'

// Firebase web config values are public identifiers (not secrets); access is
// protected by firestore.rules. Env vars override them for other projects.
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || "AIzaSyCklW75pWdpTOaxiVIz8OFRNR7EaaUuD14",
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || "vishnucrm-90dcc.firebaseapp.com",
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || "vishnucrm-90dcc",
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "vishnucrm-90dcc.firebasestorage.app",
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || "231097803577",
  appId: import.meta.env.VITE_FIREBASE_APP_ID || "1:231097803577:web:3915b51f22046dc1aabee8"
}

/**
 * Checks whether valid Firebase configuration keys have been provided
 */
export function isFirebaseConfigured() {
  const key = firebaseConfig.apiKey
  return Boolean(
    key &&
    typeof key === 'string' &&
    key.length > 10 &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId
  )
}

// Initialize Firebase App safely
let app = null
let auth = null
let db = null

try {
  const existing = getApps().length > 0
  app = existing ? getApp() : initializeApp(firebaseConfig)
  auth = getAuth(app)
  // ignoreUndefinedProperties: a stray `undefined` field must never block a sync
  db = existing ? getFirestore(app) : initializeFirestore(app, { ignoreUndefinedProperties: true })
} catch (err) {
  console.warn('Firebase initialization warning:', err)
}

export { app, auth, db }

/**
 * Translate Firebase error codes to user-friendly messages
 */
export function formatAuthError(error) {
  if (!error) return 'An unexpected error occurred. Please try again.'
  const code = error.code || ''
  const message = error.message || ''

  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.'
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.'
    case 'auth/user-not-found':
      return 'No account found with this email. Please check or sign up.'
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please verify your credentials.'
    case 'auth/email-already-in-use':
      return 'An account already exists with this email address. Please sign in.'
    case 'auth/weak-password':
      return 'Password should be at least 6 characters.'
    case 'auth/too-many-requests':
      return 'Too many attempts. Access temporarily locked for security. Please try again in a few minutes.'
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.'
    case 'auth/expired-action-code':
      return 'This password reset link has expired. Please request a new one.'
    case 'auth/configuration-not-found':
      return "Email/Password provider is not enabled in your Firebase project. Please go to Firebase Console -> Authentication -> Sign-in method, click 'Email/Password', enable it, and click Save."
    case 'auth/operation-not-allowed':
      return "Email/Password sign-in is disabled in your Firebase project. Please enable it in Firebase Console under Authentication -> Sign-in method."
    default:
      if (message.includes('API key not valid')) {
        return 'Invalid Firebase API Key. Please verify your configuration.'
      }
      return message.replace('Firebase: ', '') || 'Authentication failed.'
  }
}

/**
 * Sign in with email and password
 */
export async function loginWithEmail(email, password, rememberMe = true) {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.')
  }
  // "Remember me" off -> session ends when the browser/tab is closed (shared PCs)
  try {
    await setPersistence(auth, rememberMe ? browserLocalPersistence : browserSessionPersistence)
  } catch (err) {
    console.warn('Could not set auth persistence:', err)
  }
  const userCredential = await signInWithEmailAndPassword(auth, email.trim(), password)
  return userCredential.user
}

/**
 * Register a new user with email, password, and display name
 */
export async function registerWithEmail(email, password, fullName, profileDetails = {}) {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.')
  }
  const userCredential = await createUserWithEmailAndPassword(auth, email.trim(), password)
  const user = userCredential.user

  if (fullName && fullName.trim()) {
    try {
      await updateProfile(user, { displayName: fullName.trim() })
    } catch (err) {
      console.warn('Could not update user display name:', err)
    }
  }

  // Persist extended user profile to Cloud Firestore
  if (db && user) {
    try {
      const userDocRef = doc(db, 'users', user.uid)
      await setDoc(userDocRef, {
        uid: user.uid,
        email: user.email,
        displayName: fullName?.trim() || '',
        phone: profileDetails.phone?.trim() || '',
        gender: profileDetails.gender || '',
        dob: profileDetails.dob || '',
        avatar: profileDetails.avatar || '',
        createdAt: serverTimestamp()
      }, { merge: true })
    } catch (err) {
      console.warn('Could not save user profile details to Firestore:', err)
    }
  }

  // Optionally send verification email
  try {
    await sendEmailVerification(user)
  } catch (err) {
    console.warn('Could not send verification email:', err)
  }

  return user
}

/**
 * Send password reset email
 */
export async function sendPasswordReset(email) {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.')
  }
  await sendPasswordResetEmail(auth, email.trim())
}

/**
 * Verify password reset code from email link
 */
export async function verifyResetCode(oobCode) {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.')
  }
  return await verifyPasswordResetCode(auth, oobCode)
}

/**
 * Confirm password reset with new password
 */
export async function confirmNewPassword(oobCode, newPassword) {
  if (!auth) {
    throw new Error('Firebase Authentication is not initialized.')
  }
  await confirmPasswordReset(auth, oobCode, newPassword)
}

/**
 * Sign out current user
 */
export async function logoutUser() {
  if (!auth) return
  await signOut(auth)
}

/**
 * Listen to auth state changes
 */
export function onAuthChange(callback) {
  if (!auth) {
    callback(null)
    return () => {}
  }
  return onAuthStateChanged(auth, callback)
}

/**
 * Keep the Firebase Auth display name in step with the in-app profile name.
 */
export async function updateAccountDisplayName(name) {
  if (!auth?.currentUser || !name) return
  try {
    await updateProfile(auth.currentUser, { displayName: name })
  } catch (err) {
    console.warn('Could not update account display name:', err)
  }
}

// ---------------------------------------------------------------------------
// Portfolio cloud sync (users/{uid}.portfolio) — shared format with mobile
// ---------------------------------------------------------------------------

export class PortfolioTooLargeError extends Error {
  constructor(bytes) {
    super(`Portfolio is ${Math.round(bytes / 1024)} KB — close to Firestore's 1 MB document limit.`)
    this.name = 'PortfolioTooLargeError'
    this.bytes = bytes
  }
}

/** Account fields captured at signup (top level of users/{uid}). */
function accountFields(docData = {}) {
  return {
    displayName: docData.displayName || '',
    phone: docData.phone || '',
    gender: docData.gender || '',
    dob: docData.dob || '',
    avatar: docData.avatar || ''
  }
}

/** Legacy location written by older mobile builds. Read once as a migration fallback. */
async function readLegacyPortfolio(userId) {
  try {
    const subSnap = await getDoc(doc(db, 'users', userId, 'portfolio', 'data'))
    return subSnap.exists() ? subSnap.data() : null
  } catch {
    return null
  }
}

/**
 * Live subscription to the user's cloud portfolio.
 * onData({ portfolio, account }) fires on first load and on every remote change.
 * Returns an unsubscribe function.
 */
export function subscribeToPortfolio(userId, onData, onError) {
  if (!db || !userId) return () => {}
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
      onData({
        portfolio: raw ? normalizePortfolio(raw) : null,
        account: accountFields(data)
      })
    },
    (err) => {
      console.warn('Firestore listener error:', err.message)
      onError?.(err)
    }
  )
}

/**
 * Merge-safe push: reads the latest cloud copy inside a transaction, merges
 * local changes into it record-by-record, and writes only if something changed.
 * Never overwrites newer cloud data. Returns the merged portfolio.
 */
export async function pushPortfolio(userId, localPortfolio) {
  if (!db || !userId || !localPortfolio) return localPortfolio
  const ref = doc(db, 'users', userId)
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref)
    const cloudRaw = snap.exists() ? snap.data().portfolio : null
    const cloud = cloudRaw ? normalizePortfolio(cloudRaw) : null
    const merged = cloud ? mergePortfolios(localPortfolio, cloud) : normalizePortfolio(localPortfolio)
    if (cloud && portfolioFingerprint(cloud) === portfolioFingerprint(merged)) {
      return merged
    }
    const size = estimateSizeBytes(merged)
    if (size > FIRESTORE_SOFT_LIMIT_BYTES) throw new PortfolioTooLargeError(size)
    // Full replace of the `portfolio` field (merge:true would deep-merge stale map keys)
    tx.set(ref, { portfolio: merged, schemaVersion: SCHEMA_VERSION, updatedAt: serverTimestamp() }, { mergeFields: ['portfolio', 'schemaVersion', 'updatedAt'] })
    return merged
  })
}
