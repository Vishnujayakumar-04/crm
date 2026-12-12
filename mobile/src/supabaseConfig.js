import { Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import {
  mergePortfolios,
  normalizePortfolio,
  portfolioFingerprint,
  estimateSizeBytes,
  FIRESTORE_SOFT_LIMIT_BYTES,
  SCHEMA_VERSION
} from './utils/portfolioSync'

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://kwxfspdsgbclhenpwcqk.supabase.co'
const supabaseKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
  'sb_publishable_vti56mz3W1xGU5mpbcBckA_9jfYHVrt'

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    ...(Platform.OS !== 'web' ? { storage: AsyncStorage } : {}),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: Platform.OS === 'web'
  }
})

function normalizeUser(u) {
  if (!u) return null
  return {
    ...u,
    uid: u.id,
    displayName: u.user_metadata?.full_name || u.user_metadata?.displayName || '',
    metadata: { creationTime: u.created_at }
  }
}

export async function loginMobile(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  })
  if (error) throw error
  return normalizeUser(data.user)
}

export async function signupMobile(email, password, displayName, profileDetails = {}) {
  const cleanName = displayName?.trim() || ''
  const cleanPhone = profileDetails.phone?.trim() || ''
  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        full_name: cleanName,
        phone: cleanPhone
      }
    }
  })
  if (error) throw error
  if (!data.session) {
    throw new Error('Account created! Please check your email to confirm your address, then sign in.')
  }
  if (data.user) {
    try {
      await supabase.from('crm_portfolios').upsert(
        {
          user_id: data.user.id,
          account: {
            displayName: cleanName,
            phone: cleanPhone,
            gender: profileDetails.gender || '',
            dob: profileDetails.dob || '',
            avatar: ''
          },
          schema_version: SCHEMA_VERSION,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'user_id' }
      )
    } catch (e) {
      console.warn('Could not save mobile user profile:', e)
    }
  }
  return normalizeUser(data.user)
}

export async function logoutMobile() {
  await supabase.auth.signOut()
}

export function onMobileAuthChange(callback) {
  let active = true
  supabase.auth.getSession().then(({ data }) => {
    if (active) callback(normalizeUser(data?.session?.user || null))
  })
  const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
    if (active) callback(normalizeUser(session?.user || null))
  })
  return () => {
    active = false
    listener?.subscription?.unsubscribe()
  }
}

export async function sendMobilePasswordReset(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim())
  if (error) throw error
}

export async function updateAccountDisplayName(name) {
  if (!name) return
  try {
    const { data } = await supabase.auth.updateUser({ data: { full_name: name } })
    const uid = data?.user?.id
    if (uid) {
      const { data: row } = await supabase
        .from('crm_portfolios')
        .select('account')
        .eq('user_id', uid)
        .maybeSingle()
      const nextAccount = { ...(row?.account || {}), displayName: name }
      await supabase
        .from('crm_portfolios')
        .upsert({ user_id: uid, account: nextAccount, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    }
  } catch (err) {
    console.warn('Could not update account display name:', err)
  }
}

// ---------------------------------------------------------------------------
// Portfolio cloud sync (public.crm_portfolios) — same format as web
// ---------------------------------------------------------------------------

export class PortfolioTooLargeError extends Error {
  constructor(bytes) {
    super(`Portfolio is ${Math.round(bytes / 1024)} KB — close to the cloud storage limit.`)
    this.name = 'PortfolioTooLargeError'
    this.bytes = bytes
  }
}

function accountFields(docData = {}, userMeta = {}) {
  return {
    displayName: docData?.displayName || userMeta?.full_name || '',
    phone: docData?.phone || userMeta?.phone || '',
    gender: docData?.gender || '',
    dob: docData?.dob || '',
    avatar: docData?.avatar || ''
  }
}

export function subscribeToPortfolio(userId, onData, onError) {
  if (!userId) return () => {}
  let cancelled = false

  async function fetchInitial() {
    const [{ data: row, error }, { data: authData }] = await Promise.all([
      supabase.from('crm_portfolios').select('portfolio, account').eq('user_id', userId).maybeSingle(),
      supabase.auth.getUser()
    ])
    if (cancelled) return
    if (error) {
      console.warn('Supabase listener error:', error.message)
      onError?.(error)
      return
    }
    const raw = row?.portfolio && Object.keys(row.portfolio).length > 0 ? row.portfolio : null
    onData({
      portfolio: raw ? normalizePortfolio(raw) : null,
      account: accountFields(row?.account, authData?.user?.user_metadata)
    })
  }

  fetchInitial()

  const channel = supabase
    .channel(`crm-mobile-portfolio-${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'crm_portfolios',
        filter: `user_id=eq.${userId}`
      },
      (payload) => {
        if (cancelled) return
        const row = payload.new
        if (!row) return
        const raw = row.portfolio && Object.keys(row.portfolio).length > 0 ? row.portfolio : null
        onData({
          portfolio: raw ? normalizePortfolio(raw) : null,
          account: accountFields(row.account)
        })
      }
    )
    .subscribe()

  return () => {
    cancelled = true
    supabase.removeChannel(channel)
  }
}

export async function pushPortfolio(userId, localPortfolio) {
  if (!userId || !localPortfolio) return localPortfolio

  const { data: row, error: readErr } = await supabase
    .from('crm_portfolios')
    .select('portfolio')
    .eq('user_id', userId)
    .maybeSingle()

  if (readErr) throw readErr

  const cloudRaw = row?.portfolio && Object.keys(row.portfolio).length > 0 ? row.portfolio : null
  const cloud = cloudRaw ? normalizePortfolio(cloudRaw) : null
  const merged = cloud ? mergePortfolios(localPortfolio, cloud) : normalizePortfolio(localPortfolio)
  if (cloud && portfolioFingerprint(cloud) === portfolioFingerprint(merged)) return merged

  const size = estimateSizeBytes(merged)
  if (size > FIRESTORE_SOFT_LIMIT_BYTES) throw new PortfolioTooLargeError(size)

  const { error: writeErr } = await supabase
    .from('crm_portfolios')
    .upsert(
      {
        user_id: userId,
        portfolio: merged,
        schema_version: SCHEMA_VERSION,
        updated_at: new Date().toISOString()
      },
      { onConflict: 'user_id' }
    )
  if (writeErr) throw writeErr
  return merged
}
