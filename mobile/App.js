import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react'
import { View, Text, ScrollView, RefreshControl, Pressable, ActivityIndicator, BackHandler, useColorScheme, Platform } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import * as SystemUI from 'expo-system-ui'
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { House, Wallet, ChartColumn, PiggyBank, Plus, Cloud, CloudOff, RefreshCw, CloudAlert } from 'lucide-react-native'
import {
  onMobileAuthChange,
  logoutMobile,
  subscribeToPortfolio,
  pushPortfolio,
  updateAccountDisplayName,
  sendMobilePasswordReset,
  PortfolioTooLargeError
} from './src/supabaseConfig'
import {
  applyLocalChange,
  mergePortfolios,
  emptyPortfolio,
  normalizePortfolio,
  portfolioFingerprint,
  profileWithAccountDefaults,
  computeMonthPlan,
  monthKey,
  todayLocal
} from './src/utils/portfolioSync'
import { computePortfolioSummary } from './src/utils/data'
import { ThemeContext, palettes } from './src/ui/theme'
import { UIContext, ConfirmDialog, Toasts, Avatar, Txt } from './src/ui/kit'
import { money } from './src/ui/format'
import AuthScreen from './src/screens/AuthScreen'
import HomeScreen from './src/screens/HomeScreen'
import MoneyScreen from './src/screens/MoneyScreen'
import InsightsScreen from './src/screens/InsightsScreen'
import WealthScreen from './src/screens/WealthScreen'
import ProfileScreen from './src/screens/ProfileScreen'
import TransactionSheet from './src/sheets/TransactionSheet'
import BudgetSheet from './src/sheets/BudgetSheet'
import ImportSheet from './src/sheets/ImportSheet'
import HoldingSheet from './src/sheets/HoldingSheet'
import SavingsSheet from './src/sheets/SavingsSheet'
import ProfileSheet from './src/sheets/ProfileSheet'

const PUSH_DEBOUNCE_MS = 1200
const RETRY_INTERVAL_MS = 30000
const THEME_KEY = 'theme_pref'
const cacheKey = (uid) => `portfolio_${uid}`
const dirtyKey = (uid) => `portfolio_${uid}_dirty`

const TABS = [
  { id: 'home', label: 'Home', title: 'Home', icon: House },
  { id: 'money', label: 'Money', title: 'Money', icon: Wallet },
  { id: 'insights', label: 'Insights', title: 'Insights', icon: ChartColumn },
  { id: 'wealth', label: 'Wealth', title: 'Wealth', icon: PiggyBank }
]

export default function App() {
  const system = useColorScheme()
  const [pref, setPrefState] = useState('system')
  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((v) => v && setPrefState(v))
      .catch(() => {})
  }, [])
  const setPref = useCallback((v) => {
    setPrefState(v)
    AsyncStorage.setItem(THEME_KEY, v).catch(() => {})
  }, [])
  const scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref
  const c = palettes[scheme]
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(c.paper).catch(() => {})
  }, [c.paper])
  const theme = useMemo(() => ({ scheme, c, pref, setPref }), [scheme, c, pref, setPref])

  return (
    <SafeAreaProvider>
      <ThemeContext.Provider value={theme}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <Main />
      </ThemeContext.Provider>
    </SafeAreaProvider>
  )
}

function Main() {
  const theme = React.useContext(ThemeContext)
  const { c } = theme
  const insets = useSafeAreaInsets()
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [tab, setTab] = useState('home')
  const [moneyMonth, setMoneyMonth] = useState(monthKey())
  const [portfolio, setPortfolio] = useState(emptyPortfolio)
  const [refreshing, setRefreshing] = useState(false)
  const [cloudReady, setCloudReady] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState(null)
  // 'synced' | 'syncing' | 'offline' | 'error'
  const [syncState, setSyncState] = useState('synced')
  const [sheet, setSheet] = useState(null)
  const [toasts, setToasts] = useState([])
  const [confirmState, setConfirmState] = useState(null)
  const scrollRef = useRef(null)

  // ---------------------------------------------------------------------------
  // Toasts and confirm dialogs
  // ---------------------------------------------------------------------------
  const toast = useCallback((message, type = 'success', action) => {
    const id = Math.random().toString(36).slice(2)
    setToasts((curr) => [...curr.slice(-2), { id, message, type, action }])
    setTimeout(() => setToasts((curr) => curr.filter((t) => t.id !== id)), action ? 6000 : 3500)
  }, [])
  const dismissToast = useCallback((id) => setToasts((curr) => curr.filter((t) => t.id !== id)), [])
  const confirmResolver = useRef(null)
  const confirm = useCallback(
    (opts) =>
      new Promise((resolve) => {
        confirmResolver.current = resolve
        setConfirmState(opts)
      }),
    []
  )
  function resolveConfirm(value) {
    confirmResolver.current?.(value)
    confirmResolver.current = null
    setConfirmState(null)
  }
  const ui = useMemo(() => ({ toast, confirm }), [toast, confirm])

  // ---------------------------------------------------------------------------
  // Sync engine (unchanged logic: local first, merge-safe push, live pull)
  // ---------------------------------------------------------------------------
  const portfolioRef = useRef(portfolio)
  const uidRef = useRef(null)
  const ownerRef = useRef(null) // uid that `portfolio` belongs to
  const cloudReadyRef = useRef(false)
  const dirtyRef = useRef(false)
  const pushTimerRef = useRef(null)
  const pushingRef = useRef(false)
  const pushAgainRef = useRef(false)
  portfolioRef.current = portfolio

  function setDirty(uid, dirty) {
    dirtyRef.current = dirty
    if (!uid) return
    const op = dirty ? AsyncStorage.setItem(dirtyKey(uid), '1') : AsyncStorage.removeItem(dirtyKey(uid))
    op.catch(() => {})
  }

  async function pushNow({ manual = false } = {}) {
    const uid = uidRef.current
    if (!uid) return false
    if (!cloudReadyRef.current && !manual) return false
    if (pushingRef.current) {
      pushAgainRef.current = true
      return false
    }
    pushingRef.current = true
    setSyncState('syncing')
    const pushed = portfolioRef.current
    try {
      const merged = await pushPortfolio(uid, pushed)
      if (uidRef.current !== uid) return false
      const localNow = portfolioRef.current
      const next = mergePortfolios(localNow, merged)
      if (portfolioFingerprint(next) !== portfolioFingerprint(localNow)) {
        portfolioRef.current = next
        setPortfolio(next)
      }
      if (localNow === pushed) setDirty(uid, false)
      else pushAgainRef.current = true
      setSyncState('synced')
      setLastSyncedAt(Date.now())
      return true
    } catch (err) {
      console.warn('Cloud sync failed:', err)
      if (err instanceof PortfolioTooLargeError) {
        toast('Cloud storage is almost full. Export a backup and delete old transactions.', 'error')
      }
      const offline = /network|unavailable|offline/i.test(`${err?.code || ''} ${err?.message || ''}`)
      setSyncState(offline ? 'offline' : 'error')
      return false
    } finally {
      pushingRef.current = false
      if (pushAgainRef.current) {
        pushAgainRef.current = false
        schedulePush()
      }
    }
  }

  function schedulePush() {
    clearTimeout(pushTimerRef.current)
    pushTimerRef.current = setTimeout(() => {
      pushNow()
    }, PUSH_DEBOUNCE_MS)
  }

  /** Apply a LOCAL edit. Every data action goes through this. */
  function update(updater) {
    const uid = uidRef.current
    if (!uid) return
    setPortfolio((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      const applied = applyLocalChange(prev, next)
      portfolioRef.current = applied
      return applied
    })
    setDirty(uid, true)
    schedulePush()
  }

  useEffect(() => {
    const unsubscribe = onMobileAuthChange((firebaseUser) => {
      setUser(firebaseUser)
      setAuthLoading(false)
    })
    return () => unsubscribe()
  }, [])

  const currentUid = user?.uid || null
  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}
    clearTimeout(pushTimerRef.current)
    uidRef.current = currentUid
    cloudReadyRef.current = false
    setCloudReady(false)
    dirtyRef.current = false

    if (!currentUid) {
      ownerRef.current = null
      const empty = emptyPortfolio()
      portfolioRef.current = empty
      setPortfolio(empty)
      return undefined
    }

    ;(async () => {
      let local = emptyPortfolio()
      try {
        const [cached, dirtyFlag] = await Promise.all([AsyncStorage.getItem(cacheKey(currentUid)), AsyncStorage.getItem(dirtyKey(currentUid))])
        if (cached) local = normalizePortfolio(JSON.parse(cached))
        dirtyRef.current = dirtyFlag === '1'
      } catch (e) {
        console.warn('AsyncStorage read error', e)
      }
      if (cancelled) return
      ownerRef.current = currentUid
      portfolioRef.current = local
      setPortfolio(local)
      setSyncState('syncing')

      unsubscribe = subscribeToPortfolio(
        currentUid,
        ({ portfolio: cloud, account }) => {
          if (uidRef.current !== currentUid) return
          const localNow = portfolioRef.current
          const merged = cloud ? mergePortfolios(localNow, cloud) : localNow
          const withProfile = { ...merged, profile: profileWithAccountDefaults(merged.profile, account) }
          portfolioRef.current = withProfile
          setPortfolio(withProfile)
          cloudReadyRef.current = true
          setCloudReady(true)
          setLastSyncedAt(Date.now())

          const hasContent = ['holdings', 'savings', 'expenses', 'income', 'budgets'].some((k) => withProfile[k].length > 0)
          const differsFromCloud = cloud ? portfolioFingerprint(merged) !== portfolioFingerprint(cloud) : hasContent
          if (differsFromCloud || dirtyRef.current) schedulePush()
          else if (!pushingRef.current) setSyncState('synced')
        },
        () => setSyncState('error')
      )
    })()

    // Retry unsynced changes periodically (e.g. after coming back online)
    const retry = setInterval(() => {
      if (uidRef.current && dirtyRef.current && !pushingRef.current) pushNow()
    }, RETRY_INTERVAL_MS)

    return () => {
      cancelled = true
      unsubscribe()
      clearInterval(retry)
      clearTimeout(pushTimerRef.current)
    }
  }, [currentUid])

  // Persist every change on the device immediately (offline-safe)
  useEffect(() => {
    const uid = uidRef.current
    if (uid && ownerRef.current === uid) {
      AsyncStorage.setItem(cacheKey(uid), JSON.stringify(portfolio)).catch(() => {})
    }
  }, [portfolio])

  async function syncNow() {
    if (!user?.uid) return false
    setRefreshing(true)
    try {
      const ok = await pushNow({ manual: true })
      toast(ok ? 'Everything is synced.' : 'Sync failed. Your changes are safe on this phone and will retry automatically.', ok ? 'success' : 'error')
      return ok
    } finally {
      setRefreshing(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Derived numbers
  // ---------------------------------------------------------------------------
  const data = portfolio
  const summary = useMemo(() => computePortfolioSummary(data.holdings, data.savings), [data.holdings, data.savings])
  const thisMonth = monthKey()
  const homePlan = useMemo(() => computeMonthPlan(data, thisMonth), [data.expenses, data.income, data.budgets, thisMonth])

  // One net-worth snapshot per day (same deterministic id as the web app, so devices never duplicate it)
  useEffect(() => {
    if (!cloudReady || !currentUid) return
    if (!data.holdings.length && !data.savings.length) return
    const day = todayLocal()
    const existing = data.history.find((h) => h.id === `snap-${day}`)
    if (existing && Math.round(existing.netWorth) === Math.round(summary.netWorth) && Math.round(existing.invested) === Math.round(summary.invested)) return
    const t = setTimeout(() => recordSnapshot({ silent: true }), 1500)
    return () => clearTimeout(t)
  }, [cloudReady, currentUid, summary.netWorth, summary.invested])

  // ---------------------------------------------------------------------------
  // Actions (same behaviour as the web app)
  // ---------------------------------------------------------------------------
  const collectionOf = (kind) => (kind === 'income' ? 'income' : 'expenses')

  function saveTransaction(kind, record, originalKind) {
    const target = collectionOf(kind)
    const from = originalKind ? collectionOf(originalKind) : null
    update((curr) => {
      const next = { ...curr }
      if (from && from !== target) next[from] = curr[from].filter((r) => r.id !== record.id)
      const list = next[target] || []
      next[target] = list.some((r) => r.id === record.id) ? list.map((r) => (r.id === record.id ? record : r)) : [record, ...list]
      return next
    })
    toast(originalKind ? 'Transaction updated' : `${kind === 'income' ? 'Income' : 'Expense'} of ${money(record.amount)} added`)
  }

  function deleteTransaction(kind, id) {
    const key = collectionOf(kind)
    const removed = portfolioRef.current[key].find((r) => r.id === id)
    update((curr) => ({ ...curr, [key]: curr[key].filter((r) => r.id !== id) }))
    toast('Transaction deleted', 'info', removed ? { label: 'Undo', onClick: () => update((curr) => ({ ...curr, [key]: [removed, ...curr[key]] })) } : undefined)
  }

  function importTransactions({ expenses, income }) {
    update((curr) => ({ ...curr, expenses: [...expenses, ...curr.expenses], income: [...income, ...curr.income] }))
    const n = expenses.length + income.length
    toast(`Imported ${n} transaction${n === 1 ? '' : 's'}`)
  }

  function saveBudget(month, { amount, categoryLimits }) {
    const id = `budget-${month}`
    update((curr) => {
      const rec = { ...(curr.budgets.find((b) => b.id === id) || {}), id, month, amount, categoryLimits }
      const exists = curr.budgets.some((b) => b.id === id)
      return { ...curr, budgets: exists ? curr.budgets.map((b) => (b.id === id ? rec : b)) : [rec, ...curr.budgets] }
    })
    toast('Budget saved')
  }

  function removeBudget(month) {
    update((curr) => ({ ...curr, budgets: curr.budgets.filter((b) => b.month !== month) }))
    toast('Budget removed', 'info')
  }

  function saveRecord(key, record, label) {
    update((curr) => {
      const exists = curr[key].some((r) => r.id === record.id)
      return { ...curr, [key]: exists ? curr[key].map((r) => (r.id === record.id ? record : r)) : [record, ...curr[key]] }
    })
    toast(label)
  }

  function deleteRecord(key, id, label) {
    const removed = portfolioRef.current[key].find((r) => r.id === id)
    update((curr) => ({ ...curr, [key]: curr[key].filter((r) => r.id !== id) }))
    toast(label, 'info', removed ? { label: 'Undo', onClick: () => update((curr) => ({ ...curr, [key]: [removed, ...curr[key]] })) } : undefined)
  }

  function recordSnapshot({ silent = false } = {}) {
    const day = todayLocal()
    const s = computePortfolioSummary(portfolioRef.current.holdings, portfolioRef.current.savings)
    const snap = {
      id: `snap-${day}`,
      timestamp: Date.now(),
      day,
      date: new Date().toLocaleDateString('en-IN', { month: 'short', day: 'numeric' }),
      netWorth: s.netWorth,
      invested: s.invested,
      current: s.current,
      savings: s.savings
    }
    update((curr) => {
      const others = curr.history.filter((h) => h.id !== snap.id && h.day !== day)
      return { ...curr, history: [...others, snap].slice(-60) }
    })
    if (!silent) toast(`Net worth of ${money(s.netWorth, { whole: true })} recorded for today`)
  }

  function updateProfile(profile) {
    update((curr) => ({ ...curr, profile: { ...(curr.profile || {}), ...profile } }))
    if (profile.name && profile.name !== user?.displayName) updateAccountDisplayName(profile.name)
    toast('Profile saved')
  }

  function replaceAllData(imported) {
    update((curr) => ({ ...imported, deleted: curr.deleted || {} }))
    toast('Backup restored')
  }

  function resetAll() {
    update((curr) => ({ ...emptyPortfolio(), profile: curr.profile, deleted: curr.deleted || {} }))
    toast('All records deleted', 'info')
  }

  async function sendResetEmail() {
    try {
      await sendMobilePasswordReset(user.email)
      toast(`Password reset link sent to ${user.email}`)
    } catch (err) {
      toast(err?.message || 'Could not send the reset email. Try again later.', 'error')
    }
  }

  async function logout() {
    const uid = uidRef.current
    if (uid && dirtyRef.current) {
      const ok = await pushNow({ manual: true })
      if (!ok) {
        const leave = await confirm({
          title: 'Sign out without syncing?',
          message: 'Some changes have not reached the cloud yet (you may be offline). Signing out removes them from this phone.',
          confirmLabel: 'Sign out anyway',
          danger: true
        })
        if (!leave) return
      }
    }
    clearTimeout(pushTimerRef.current)
    uidRef.current = null
    ownerRef.current = null
    if (uid) await AsyncStorage.multiRemove([cacheKey(uid), dirtyKey(uid)]).catch(() => {})
    setSheet(null)
    try {
      await logoutMobile()
    } catch (err) {
      console.warn('Logout error', err)
    }
    setUser(null)
    setTab('home')
  }

  const actions = {
    saveTransaction,
    deleteTransaction,
    importTransactions,
    saveBudget,
    removeBudget,
    saveHolding: (rec, isEdit) => saveRecord('holdings', rec, isEdit ? `${rec.name} updated` : `${rec.name} added`),
    deleteHolding: (id) => deleteRecord('holdings', id, 'Investment removed'),
    saveSaving: (rec, isEdit) => saveRecord('savings', rec, isEdit ? `${rec.name} updated` : `${rec.name} added`),
    deleteSaving: (id) => deleteRecord('savings', id, 'Account removed'),
    recordSnapshot,
    updateProfile,
    replaceAllData,
    resetAll,
    syncNow,
    logout,
    sendResetEmail
  }

  const openSheet = useCallback((spec) => setSheet(spec), [])
  const closeSheet = useCallback(() => setSheet(null), [])
  const go = useCallback((next) => {
    setTab(next)
    scrollRef.current?.scrollTo?.({ y: 0, animated: false })
  }, [])

  // Android back: close the sheet first, then return to Home
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheet) {
        setSheet(null)
        return true
      }
      if (user && tab !== 'home') {
        go('home')
        return true
      }
      return false
    })
    return () => sub.remove()
  }, [sheet, tab, user, go])

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  if (authLoading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.paper, gap: 12 }}>
        <Txt v="h2">Portfolio CRM</Txt>
        <ActivityIndicator color={c.brand} />
      </View>
    )
  }

  if (!user) {
    return (
      <UIContext.Provider value={ui}>
        <AuthScreen />
      </UIContext.Provider>
    )
  }

  const userName = data.profile?.name || user.displayName || user.email?.split('@')[0] || 'You'
  const tabMeta = tab === 'profile' ? { title: 'Profile' } : TABS.find((t) => t.id === tab)
  const screenProps = { data, summary, openSheet, go, actions, user }

  return (
    <UIContext.Provider value={ui}>
      <View style={{ flex: 1, backgroundColor: c.paper }}>
        {/* Top bar */}
        <View style={{ paddingTop: insets.top, backgroundColor: c.paper, borderBottomWidth: 1, borderBottomColor: c.line }}>
          <View style={{ height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 8 }}>
            <Txt v="title" role="heading" style={{ flex: 1, fontSize: 22 }}>{tabMeta.title}</Txt>
            <SyncButton state={syncState} onPress={syncNow} />
            <Pressable role="button" aria-label="Profile and settings" onPress={() => go('profile')} hitSlop={6}>
              <Avatar uri={data.profile?.avatar} name={userName} size={34} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1 }}
          contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 110, maxWidth: 720, width: '100%', alignSelf: 'center' }}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={syncNow} tintColor={c.brand} colors={[c.brand]} />}
        >
          {tab === 'home' && <HomeScreen {...screenProps} plan={homePlan} userName={userName} />}
          {tab === 'money' && <MoneyScreen {...screenProps} month={moneyMonth} setMonth={setMoneyMonth} />}
          {tab === 'insights' && <InsightsScreen {...screenProps} />}
          {tab === 'wealth' && <WealthScreen {...screenProps} />}
          {tab === 'profile' && (
            <ProfileScreen {...screenProps} themePref={theme.pref} setThemePref={theme.setPref} syncState={syncState} lastSyncedAt={lastSyncedAt} />
          )}
        </ScrollView>

        {/* Bottom navigation with the add button in the middle */}
        <View
          role="tablist"
          style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom, backgroundColor: c.surface, borderTopWidth: 1, borderTopColor: c.line }}
        >
          <View style={{ height: 64, flexDirection: 'row', alignItems: 'center' }}>
            {TABS.slice(0, 2).map((t) => (
              <TabButton key={t.id} t={t} active={tab === t.id} onPress={() => go(t.id)} />
            ))}
            <View style={{ flex: 1, alignItems: 'center' }}>
              <Pressable
                role="button"
                aria-label="Add transaction"
                onPress={() => openSheet({ type: 'transaction', kind: 'expense', date: tab === 'money' && moneyMonth !== thisMonth ? `${moneyMonth}-01` : undefined })}
                style={({ pressed }) => ({
                  width: 56,
                  height: 56,
                  borderRadius: 28,
                  marginTop: -22,
                  backgroundColor: c.brand,
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: pressed ? 0.85 : 1,
                  shadowColor: '#000',
                  shadowOpacity: 0.18,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 6
                })}
              >
                <Plus size={26} color={c.onBrand} strokeWidth={2.6} />
              </Pressable>
            </View>
            {TABS.slice(2).map((t) => (
              <TabButton key={t.id} t={t} active={tab === t.id} onPress={() => go(t.id)} />
            ))}
          </View>
        </View>

        <TransactionSheet
          open={sheet?.type === 'transaction'}
          spec={sheet?.type === 'transaction' ? sheet : null}
          data={data}
          onClose={closeSheet}
          onSave={saveTransaction}
          onDelete={deleteTransaction}
          onImport={() => setTimeout(() => openSheet({ type: 'import' }), Platform.OS === 'ios' ? 450 : 50)}
        />
        <BudgetSheet open={sheet?.type === 'budget'} month={sheet?.month || thisMonth} data={data} onClose={closeSheet} onSave={saveBudget} onRemove={removeBudget} />
        <ImportSheet open={sheet?.type === 'import'} data={data} onClose={closeSheet} onImport={importTransactions} />
        <HoldingSheet open={sheet?.type === 'holding'} record={sheet?.type === 'holding' ? sheet.record : null} onClose={closeSheet} onSave={actions.saveHolding} onDelete={actions.deleteHolding} />
        <SavingsSheet open={sheet?.type === 'saving'} record={sheet?.type === 'saving' ? sheet.record : null} onClose={closeSheet} onSave={actions.saveSaving} onDelete={actions.deleteSaving} />
        <ProfileSheet open={sheet?.type === 'profile'} profile={data.profile} email={user.email} onClose={closeSheet} onSave={updateProfile} />

        <Toasts toasts={toasts} onDismiss={dismissToast} />
        <ConfirmDialog state={confirmState} onResolve={resolveConfirm} />
      </View>
    </UIContext.Provider>
  )
}

function TabButton({ t, active, onPress }) {
  const { c } = React.useContext(ThemeContext)
  const Icon = t.icon
  return (
    <Pressable role="tab" aria-selected={active} aria-label={t.label} onPress={onPress} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, height: '100%' }}>
      <Icon size={22} color={active ? c.ink : c.faint} strokeWidth={active ? 2.4 : 2} />
      <Text style={{ fontSize: 11, fontWeight: active ? '800' : '600', color: active ? c.ink : c.faint }}>{t.label}</Text>
    </Pressable>
  )
}

function SyncButton({ state, onPress }) {
  const { c } = React.useContext(ThemeContext)
  const Icon = state === 'syncing' ? RefreshCw : state === 'offline' ? CloudOff : state === 'error' ? CloudAlert : Cloud
  const color = state === 'error' ? c.brick : state === 'offline' ? c.amber : c.muted
  const label = { synced: 'Synced. Tap to sync now', syncing: 'Syncing', offline: 'Offline. Tap to retry', error: 'Sync failed. Tap to retry' }[state] || 'Sync now'
  return (
    <Pressable role="button" aria-label={label} onPress={onPress} hitSlop={6} style={{ width: 40, height: 40, alignItems: 'center', justifyContent: 'center' }}>
      <Icon size={20} color={color} strokeWidth={2.2} />
    </Pressable>
  )
}
