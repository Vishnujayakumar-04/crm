import { createClient } from '@supabase/supabase-js'
import {
  mergePortfolios,
  normalizePortfolio,
  portfolioFingerprint,
  estimateSizeBytes,
  FIRESTORE_SOFT_LIMIT_BYTES,
  SCHEMA_VERSION
} from './portfolioSync'

// Supabase project config (publishable key is safe for client apps; access is
// protected by Postgres Row-Level Security on public.crm_portfolios).
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || 'https://kwxfspdsgbclhenpwcqk.supabase.co'
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_vti56mz3W1xGU5mpbcBckA_9jfYHVrt'

export function isSupabaseConfigured() {
  return Boolean(
    supabaseUrl &&
    supabaseKey &&
    typeof supabaseUrl === 'string' &&
    supabaseUrl.startsWith('https://') &&
    supabaseKey.length > 15
  )
}

export const supabase = isSupabaseConfigured()
  ? createClient(supabaseUrl, supabaseKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true
      }
    })
  : null

function normalizeUser(u) {
  if (!u) return null
  return {
    ...u,
    uid: u.id,
    displayName: u.user_metadata?.full_name || u.user_metadata?.displayName || '',
    metadata: { creationTime: u.created_at }
  }
}

export function formatAuthError(error) {
  if (!error) return 'An unexpected error occurred. Please try again.'
  const msg = String(error.message || '')
  const lower = msg.toLowerCase()

  if (lower.includes('invalid login credentials')) return 'Incorrect email or password. Please verify your credentials.'
  if (lower.includes('user already registered') || lower.includes('already been registered')) return 'An account already exists with this email address. Please sign in.'
  if (lower.includes('email not confirmed')) return 'Please confirm your email address from your inbox before signing in.'
  if (lower.includes('password should be at least')) return 'Password should be at least 6 characters.'
  if (lower.includes('unable to validate email') || lower.includes('invalid email')) return 'Please enter a valid email address.'
  if (lower.includes('rate limit') || lower.includes('too many requests')) return 'Too many attempts. Please wait a few minutes and try again.'
  if (lower.includes('failed to fetch') || lower.includes('network')) return 'Network error. Please check your internet connection.'
  return msg || 'Authentication failed.'
}

export async function loginWithEmail(email, password) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password
  })
  if (error) throw error
  return normalizeUser(data.user)
}

export async function registerWithEmail(email, password, fullName, profileDetails = {}) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const cleanName = fullName?.trim() || ''
  const cleanPhone = profileDetails.phone?.trim() || ''

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      data: {
        full_name: cleanName,
        phone: cleanPhone
      }
    }
  })
  if (error) throw error

  const user = data.user
  if (!data.session) {
    return { needsConfirmation: true, email: email.trim(), user: normalizeUser(user) }
  }

  if (user) {
    const account = {
      displayName: cleanName,
      phone: cleanPhone,
      gender: profileDetails.gender || '',
      dob: profileDetails.dob || '',
      avatar: profileDetails.avatar || ''
    }
    const { error: upsertErr } = await supabase
      .from('crm_portfolios')
      .upsert(
        {
          user_id: user.id,
          account,
          schema_version: SCHEMA_VERSION,
          updated_at: new Date().toISOString()
        },
        { onConflict: 'user_id' }
      )
    if (upsertErr) console.warn('Could not initialize user portfolio row:', upsertErr.message)
  }

  return normalizeUser(user)
}

export async function sendPasswordReset(email) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: typeof window !== 'undefined' ? window.location.origin : undefined
  })
  if (error) throw error
}

export async function confirmNewPassword(newPassword) {
  if (!supabase) throw new Error('Supabase is not configured.')
  const { error } = await supabase.auth.updateUser({ password: newPassword })
  if (error) throw error
}

export async function logoutUser() {
  if (!supabase) return
  await supabase.auth.signOut()
}

export function onAuthChange(callback) {
  if (!supabase) {
    callback(null)
    return () => {}
  }
  let active = true
  supabase.auth.getSession().then(({ data }) => {
    if (active) callback(normalizeUser(data?.session?.user || null), 'INITIAL_SESSION')
  })
  const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
    if (active) callback(normalizeUser(session?.user || null), event)
  })
  return () => {
    active = false
    listener?.subscription?.unsubscribe()
  }
}

export async function updateAccountDisplayName(name) {
  if (!supabase || !name) return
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
// Portfolio cloud sync (public.crm_portfolios) — shared format with mobile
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
  if (!supabase || !userId) return () => {}
  let cancelled = false

  async function fetchInitial() {
    const [{ data: row, error }, { data: authData }] = await Promise.all([
      supabase.from('crm_portfolios').select('portfolio, account').eq('user_id', userId).maybeSingle(),
      supabase.auth.getUser()
    ])
    if (cancelled) return
    if (error) {
      console.warn('Supabase fetch error:', error.message)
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
    .channel(`crm-portfolio-${userId}`)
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
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR') {
        console.warn('Supabase realtime channel error')
      }
    })

  return () => {
    cancelled = true
    supabase.removeChannel(channel)
  }
}

export async function pushPortfolio(userId, localPortfolio) {
  if (!supabase || !userId || !localPortfolio) return localPortfolio

  const { data: row, error: readErr } = await supabase
    .from('crm_portfolios')
    .select('portfolio')
    .eq('user_id', userId)
    .maybeSingle()

  if (readErr) throw readErr

  const cloudRaw = row?.portfolio && Object.keys(row.portfolio).length > 0 ? row.portfolio : null
  const cloud = cloudRaw ? normalizePortfolio(cloudRaw) : null
  const merged = cloud ? mergePortfolios(localPortfolio, cloud) : normalizePortfolio(localPortfolio)

  if (cloud && portfolioFingerprint(cloud) === portfolioFingerprint(merged)) {
    return merged
  }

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
