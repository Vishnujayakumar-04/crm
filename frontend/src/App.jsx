import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Home, Wallet, ChartColumn, PiggyBank, Plus, Loader2, Cloud, CloudOff, RefreshCw, AlertTriangle, Moon, Sun } from 'lucide-react'
import AuthGate from './components/AuthGate'
import HomeScreen from './screens/HomeScreen'
import MoneyScreen from './screens/MoneyScreen'
import ProfileScreen from './screens/ProfileScreen'
import TransactionSheet from './sheets/TransactionSheet'
import BudgetSheet from './sheets/BudgetSheet'
import HoldingSheet from './sheets/HoldingSheet'
import SavingsSheet from './sheets/SavingsSheet'
import ProfileSheet from './sheets/ProfileSheet'
import { UIContext, Toasts, ConfirmDialog, Avatar, cx, IconButton } from './ui/primitives'
import { money } from './ui/format'
import {
  getTheme,
  saveTheme,
  loadUserData,
  saveUserData,
  clearLocalUserData,
  isLocalDirty,
  setLocalDirty,
  computePortfolioSummary
} from './utils/storage'
import {
  onAuthChange,
  logoutUser,
  subscribeToPortfolio,
  pushPortfolio,
  updateAccountDisplayName,
  sendPasswordReset,
  PortfolioTooLargeError
} from './utils/supabase'
import {
  applyLocalChange,
  mergePortfolios,
  emptyPortfolio,
  portfolioFingerprint,
  profileWithAccountDefaults,
  computeMonthPlan,
  monthKey,
  todayLocal
} from './utils/portfolioSync'

// Chart-heavy screens load on first visit
const InsightsScreen = lazy(() => import('./screens/InsightsScreen'))
const WealthScreen = lazy(() => import('./screens/WealthScreen'))
const ImportSheet = lazy(() => import('./sheets/ImportSheet'))

const PUSH_DEBOUNCE_MS = 1200
const TABS = ['home', 'money', 'insights', 'wealth', 'profile']
const NAV = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'insights', label: 'Insights', icon: ChartColumn },
  { id: 'wealth', label: 'Wealth', icon: PiggyBank }
]
const TITLES = { home: 'Home', money: 'Money', insights: 'Insights', wealth: 'Wealth', profile: 'Profile' }

function tabFromHash() {
  const h = window.location.hash.replace('#', '')
  return TABS.includes(h) ? h : 'home'
}

function resolveTheme(pref) {
  if (pref === 'dark' || pref === 'light') return pref
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [themePref, setThemePref] = useState(() => getTheme() || 'dark')
  const [resolvedTheme, setResolvedTheme] = useState(() => resolveTheme(getTheme() || 'dark'))
  const [tab, setTabState] = useState(tabFromHash)
  const [data, setData] = useState(emptyPortfolio)
  const [cloudReady, setCloudReady] = useState(false)
  const [moneyMonth, setMoneyMonth] = useState(() => monthKey())
  const [sheet, setSheet] = useState(null)
  const [toasts, setToasts] = useState([])
  const [confirmState, setConfirmState] = useState(null)
  const [lastSyncedAt, setLastSyncedAt] = useState(null)

  // Sync bookkeeping (refs so async callbacks always see the latest values)
  const dataRef = useRef(data)
  const uidRef = useRef(null)
  const cloudReadyRef = useRef(false) // first cloud snapshot received for this uid
  const pushTimerRef = useRef(null)
  const pushingRef = useRef(false)
  dataRef.current = data

  // Sync state: 'synced' | 'syncing' | 'offline' | 'error'
  const [syncState, setSyncState] = useState(() => (typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced'))

  // ---------------------------------------------------------------------------
  // Toasts + confirm (shared with every screen through UIContext)
  // ---------------------------------------------------------------------------
  const toast = useCallback((message, type = 'success', action) => {
    const id = Date.now() + Math.random()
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
  // Navigation (hash based, so browser back/forward and refresh keep the tab)
  // ---------------------------------------------------------------------------
  const go = useCallback((next) => {
    if (!TABS.includes(next)) return
    if (window.location.hash !== `#${next}`) window.location.hash = next
    setTabState(next)
    window.scrollTo({ top: 0 })
  }, [])
  useEffect(() => {
    const onHash = () => setTabState(tabFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  // ---------------------------------------------------------------------------
  // Theme: light / dark / follow the device
  // ---------------------------------------------------------------------------
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)')
    const apply = () => {
      const resolved = resolveTheme(themePref)
      setResolvedTheme(resolved)
      document.documentElement.classList.toggle('dark', resolved === 'dark')
      document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', resolved === 'dark' ? '#090D16' : '#F5F7FA'))
    }
    apply()
    saveTheme(themePref)
    if (themePref !== 'system' || !media) return undefined
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [themePref])

  // ---------------------------------------------------------------------------
  // Cloud sync engine
  //  - local edits go through update(): records are stamped, deletes tombstoned
  //  - edits are saved to localStorage immediately, then pushed (debounced) with
  //    a merge-safe Firestore transaction, so no device can overwrite another
  //  - a live listener merges changes made on other devices into this one
  // ---------------------------------------------------------------------------
  const dataOwnerRef = useRef(null) // uid that `data` currently belongs to
  const pushAgainRef = useRef(false)

  async function pushNow({ manual = false } = {}) {
    const uid = uidRef.current
    if (!uid) return false
    if (!cloudReadyRef.current && !manual) return false
    if (pushingRef.current) {
      pushAgainRef.current = true
      return false
    }
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSyncState('offline')
      return false
    }
    pushingRef.current = true
    setSyncState('syncing')
    const pushed = dataRef.current
    try {
      const merged = await pushPortfolio(uid, pushed)
      if (uidRef.current !== uid) return false
      const localNow = dataRef.current
      const next = mergePortfolios(localNow, merged)
      if (portfolioFingerprint(next) !== portfolioFingerprint(localNow)) {
        dataRef.current = next
        setData(next)
      }
      if (localNow === pushed) {
        setLocalDirty(uid, false)
      } else {
        pushAgainRef.current = true // edits arrived while pushing
      }
      setSyncState('synced')
      setLastSyncedAt(Date.now())
      return true
    } catch (err) {
      console.warn('Cloud sync failed:', err)
      if (err instanceof PortfolioTooLargeError) {
        toast('Cloud storage for this account is almost full. Export a backup, then delete old transactions or the profile photo.', 'error')
      }
      setSyncState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error')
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

  /** Apply a LOCAL edit. All data handlers go through this. */
  function update(updater) {
    const uid = uidRef.current
    if (!uid) return
    setData((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      return applyLocalChange(prev, next)
    })
    setLocalDirty(uid, true)
    schedulePush()
  }

  // Auth state only — data loading is keyed on the uid below
  useEffect(() => {
    const unsubscribe = onAuthChange((user) => {
      setCurrentUser(user)
      setAuthLoading(false)
    })
    return () => unsubscribe()
  }, [])

  // Load this user's local cache, then subscribe to live cloud changes
  const currentUid = currentUser?.uid || null
  useEffect(() => {
    clearTimeout(pushTimerRef.current)
    uidRef.current = currentUid
    cloudReadyRef.current = false
    setCloudReady(false)

    if (!currentUid) {
      dataOwnerRef.current = null
      const empty = emptyPortfolio()
      dataRef.current = empty
      setData(empty)
      return undefined
    }

    const local = loadUserData(currentUid)
    dataOwnerRef.current = currentUid
    dataRef.current = local
    setData(local)
    setSyncState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing')

    const unsubscribe = subscribeToPortfolio(
      currentUid,
      ({ portfolio: cloud, account }) => {
        if (uidRef.current !== currentUid) return
        const localNow = dataRef.current
        const merged = cloud ? mergePortfolios(localNow, cloud) : localNow
        const withProfile = { ...merged, profile: profileWithAccountDefaults(merged.profile, account) }
        dataRef.current = withProfile
        setData(withProfile)
        cloudReadyRef.current = true
        setCloudReady(true)

        const hasContent = ['holdings', 'savings', 'expenses', 'income', 'budgets'].some((k) => withProfile[k].length > 0)
        const differsFromCloud = cloud ? portfolioFingerprint(merged) !== portfolioFingerprint(cloud) : hasContent
        if (differsFromCloud || isLocalDirty(currentUid)) {
          schedulePush()
        } else if (!pushingRef.current) {
          setSyncState('synced')
          setLastSyncedAt(Date.now())
        }
      },
      () => setSyncState(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error')
    )

    return () => {
      unsubscribe()
      clearTimeout(pushTimerRef.current)
    }
  }, [currentUid])

  // Persist every change to this device immediately (offline-safe)
  useEffect(() => {
    const uid = uidRef.current
    if (uid && dataOwnerRef.current === uid) {
      saveUserData(uid, data)
    }
  }, [data])

  // Network status + retry of unsynced changes
  useEffect(() => {
    function handleOnline() {
      if (uidRef.current && isLocalDirty(uidRef.current)) {
        toast('Back online. Syncing your changes.', 'info')
        schedulePush()
      } else {
        setSyncState('synced')
      }
    }
    function handleOffline() {
      setSyncState('offline')
      toast('You are offline. Changes are saved on this device and will sync when you reconnect.', 'info')
    }
    const retry = setInterval(() => {
      const uid = uidRef.current
      if (uid && isLocalDirty(uid) && !pushingRef.current && navigator.onLine) pushNow()
    }, 30000)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      clearInterval(retry)
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  async function syncNow() {
    if (!currentUser) return
    if (!navigator.onLine) {
      setSyncState('offline')
      toast('You are offline. Changes are saved on this device and will sync later.', 'error')
      return
    }
    const ok = await pushNow({ manual: true })
    toast(ok ? 'Everything is synced.' : 'Sync failed. Your changes are safe on this device and will retry automatically.', ok ? 'success' : 'error')
  }

  // ---------------------------------------------------------------------------
  // Derived numbers
  // ---------------------------------------------------------------------------
  const summary = useMemo(() => computePortfolioSummary(data.holdings, data.savings), [data.holdings, data.savings])
  const thisMonth = monthKey()
  const homePlan = useMemo(() => computeMonthPlan(data, thisMonth), [data.expenses, data.income, data.budgets, thisMonth])

  // One net-worth snapshot per day, kept up to date automatically (feeds the trend chart).
  // Deterministic id so two devices write the same record instead of duplicates.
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
  // Actions (every edit goes through update() so it syncs everywhere)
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
    const removed = dataRef.current[key].find((r) => r.id === id)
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
    const removed = dataRef.current[key].find((r) => r.id === id)
    update((curr) => ({ ...curr, [key]: curr[key].filter((r) => r.id !== id) }))
    toast(label, 'info', removed ? { label: 'Undo', onClick: () => update((curr) => ({ ...curr, [key]: [removed, ...curr[key]] })) } : undefined)
  }

  function recordSnapshot({ silent = false } = {}) {
    const day = todayLocal()
    const s = computePortfolioSummary(dataRef.current.holdings, dataRef.current.savings)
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
      // one snapshot per calendar day (older builds used random ids)
      const others = curr.history.filter((h) => h.id !== snap.id && h.day !== day)
      return { ...curr, history: [...others, snap].slice(-60) }
    })
    if (!silent) toast(`Net worth of ${money(s.netWorth, { whole: true })} recorded for today`)
  }

  function updateProfile(profile) {
    update((curr) => ({ ...curr, profile: { ...(curr.profile || {}), ...profile } }))
    if (profile.name && profile.name !== currentUser?.displayName) updateAccountDisplayName(profile.name)
    toast('Profile saved')
  }

  /** Replaces all data (backup import). Goes through update() so it syncs correctly. */
  function replaceAllData(imported) {
    update((curr) => ({ ...imported, deleted: curr.deleted || {} }))
    toast('Backup restored')
  }

  /** Deletes every record for this account on all devices (profile is kept). */
  function resetAll() {
    update((curr) => ({ ...emptyPortfolio(), profile: curr.profile, deleted: curr.deleted || {} }))
    toast('All records deleted', 'info')
  }

  async function sendResetEmail() {
    try {
      await sendPasswordReset(currentUser.email)
      toast(`Password reset link sent to ${currentUser.email}`)
    } catch (err) {
      toast(err?.message || 'Could not send the reset email. Try again later.', 'error')
    }
  }

  async function logout() {
    const uid = currentUser?.uid
    if (uid && isLocalDirty(uid)) {
      const ok = await pushNow({ manual: true })
      if (!ok) {
        const leave = await confirm({
          title: 'Sign out without syncing?',
          message: 'Some changes have not reached the cloud yet (you may be offline). Signing out removes them from this device.',
          confirmLabel: 'Sign out anyway',
          danger: true
        })
        if (!leave) return
      }
    }
    clearTimeout(pushTimerRef.current)
    uidRef.current = null
    if (uid) clearLocalUserData(uid)
    setSheet(null)
    await logoutUser()
    setCurrentUser(null)
    go('home')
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

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <div className="flex items-center gap-2 text-sm font-semibold text-muted">
          <Loader2 size={16} className="animate-spin" aria-hidden="true" />
          Opening your money
        </div>
      </div>
    )
  }

  if (!currentUser) {
    return (
      <UIContext.Provider value={ui}>
        <AuthGate onUnlock={(user) => setCurrentUser(user)} theme={resolvedTheme} onToggleTheme={() => setThemePref(resolvedTheme === 'dark' ? 'light' : 'dark')} />
      </UIContext.Provider>
    )
  }

  const userName = data.profile?.name || currentUser.displayName || currentUser.email?.split('@')[0] || 'there'
  const avatar = data.profile?.avatar
  const addTransaction = () => openSheet({ type: 'transaction', kind: 'expense' })

  const screenProps = { data, summary, openSheet, go, actions }
  let screen
  if (tab === 'home') screen = <HomeScreen {...screenProps} plan={homePlan} userName={userName} />
  else if (tab === 'money') screen = <MoneyScreen {...screenProps} month={moneyMonth} setMonth={setMoneyMonth} />
  else if (tab === 'insights') screen = <InsightsScreen {...screenProps} />
  else if (tab === 'wealth') screen = <WealthScreen {...screenProps} />
  else screen = (
    <ProfileScreen
      {...screenProps}
      user={currentUser}
      themePref={themePref}
      setThemePref={setThemePref}
      syncState={syncState}
      lastSyncedAt={lastSyncedAt}
    />
  )

  return (
    <UIContext.Provider value={ui}>
      <div className="min-h-screen bg-paper text-ink md:flex">
        {/* Desktop sidebar */}
        <aside className="sticky top-0 hidden h-screen w-[252px] shrink-0 flex-col border-r border-line bg-surface/80 px-4 py-5 backdrop-blur-xl dark:border-white/10 md:flex">
          <div className="px-2 pb-6">
            <p className="text-[17px] font-extrabold tracking-tight">Portfolio CRM</p>
            <p className="text-[12px] font-semibold text-muted">Personal Wealth &amp; Money</p>
          </div>
          <button
            type="button"
            onClick={addTransaction}
            className="mb-5 inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-gradient-to-br from-brand-500 to-brand-600 text-[15px] font-bold text-white shadow-[0_6px_18px_-6px_rgb(16_185_129/0.55)] transition-all hover:brightness-110"
          >
            <Plus size={18} strokeWidth={2.4} aria-hidden="true" />
            Add transaction
          </button>
          <nav aria-label="Main" className="flex flex-col gap-0.5">
            {NAV.map((item) => (
              <SideLink key={item.id} item={item} active={tab === item.id} onClick={() => go(item.id)} />
            ))}
          </nav>
          <div className="mt-auto space-y-1">
            <SyncBadge state={syncState} onClick={syncNow} />
            <button
              type="button"
              onClick={() => setThemePref(resolvedTheme === 'dark' ? 'light' : 'dark')}
              className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-muted hover:bg-sunken hover:text-ink"
            >
              {resolvedTheme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
              {resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
            </button>
            <button
              type="button"
              onClick={() => go('profile')}
              aria-current={tab === 'profile' ? 'page' : undefined}
              className={cx('flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-sunken', tab === 'profile' && 'bg-sunken')}
            >
              <Avatar src={avatar} name={userName} size={34} />
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{userName}</span>
                <span className="block truncate text-xs text-muted">{currentUser.email}</span>
              </span>
            </button>
          </div>
        </aside>

        <div className="min-w-0 flex-1">
          {/* Mobile top bar */}
          <header className="pt-safe sticky top-0 z-30 border-b border-line/70 bg-paper/90 backdrop-blur-md md:hidden">
            <div className="flex h-14 items-center justify-between px-4">
              <h1 className="text-xl font-extrabold tracking-tight">{TITLES[tab]}</h1>
              <div className="flex items-center gap-1">
                <SyncIcon state={syncState} onClick={syncNow} />
                <button type="button" onClick={() => go('profile')} aria-label="Profile and settings" className="rounded-full p-1">
                  <Avatar src={avatar} name={userName} size={32} />
                </button>
              </div>
            </div>
          </header>

          <main className="mx-auto w-full max-w-[1120px] px-4 pb-[calc(104px+env(safe-area-inset-bottom,0px))] pt-4 md:px-10 md:pb-16 md:pt-9">
            <Suspense fallback={<ScreenLoading />}>{screen}</Suspense>
          </main>
        </div>

        {/* Mobile bottom navigation */}
        <nav aria-label="Main" className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md md:hidden">
          <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
            {NAV.slice(0, 2).map((item) => (
              <BottomLink key={item.id} item={item} active={tab === item.id} onClick={() => go(item.id)} />
            ))}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={addTransaction}
                aria-label="Add transaction"
                className="-mt-6 flex h-14 w-14 items-center justify-center rounded-full bg-brand text-white shadow-lift ring-4 ring-paper transition-transform active:scale-95"
              >
                <Plus size={26} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
            {NAV.slice(2).map((item) => (
              <BottomLink key={item.id} item={item} active={tab === item.id} onClick={() => go(item.id)} />
            ))}
          </div>
        </nav>

        {/* Sheets */}
        <TransactionSheet
          open={sheet?.type === 'transaction'}
          spec={sheet?.type === 'transaction' ? sheet : null}
          data={data}
          onClose={closeSheet}
          onSave={saveTransaction}
          onDelete={deleteTransaction}
          onImport={() => openSheet({ type: 'import' })}
        />
        <BudgetSheet open={sheet?.type === 'budget'} month={sheet?.month || thisMonth} data={data} onClose={closeSheet} onSave={saveBudget} onRemove={removeBudget} />
        {sheet?.type === 'import' && (
          <Suspense fallback={null}>
            <ImportSheet open data={data} onClose={closeSheet} onImport={importTransactions} />
          </Suspense>
        )}
        <HoldingSheet open={sheet?.type === 'holding'} record={sheet?.record} onClose={closeSheet} onSave={actions.saveHolding} onDelete={actions.deleteHolding} />
        <SavingsSheet open={sheet?.type === 'saving'} record={sheet?.record} onClose={closeSheet} onSave={actions.saveSaving} onDelete={actions.deleteSaving} />
        <ProfileSheet open={sheet?.type === 'profile'} profile={data.profile} email={currentUser.email} onClose={closeSheet} onSave={updateProfile} />

        <ConfirmDialog state={confirmState} onResolve={resolveConfirm} />
        <Toasts toasts={toasts} onDismiss={dismissToast} />
      </div>
    </UIContext.Provider>
  )
}

function SideLink({ item, active, onClick }) {
  const Icon = item.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cx(
        'flex h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-bold transition-colors',
        active
          ? 'bg-brand/15 text-brand border border-brand/25'
          : 'text-muted hover:bg-sunken/70 hover:text-ink border border-transparent'
      )}
    >
      <Icon size={19} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
      {item.label}
    </button>
  )
}

function BottomLink({ item, active, onClick }) {
  const Icon = item.icon
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? 'page' : undefined}
      className={cx('flex h-full flex-col items-center justify-center gap-1 text-[11px] font-bold', active ? 'text-brand' : 'text-faint')}
    >
      <Icon size={22} strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
      {item.label}
    </button>
  )
}

const SYNC_COPY = {
  synced: { icon: Cloud, label: 'Synced', tone: 'text-muted' },
  syncing: { icon: RefreshCw, label: 'Syncing', tone: 'text-muted', spin: true },
  offline: { icon: CloudOff, label: 'Offline, saved on this device', tone: 'text-amber' },
  error: { icon: AlertTriangle, label: 'Sync failed, tap to retry', tone: 'text-brick' }
}

function SyncBadge({ state, onClick }) {
  const s = SYNC_COPY[state] || SYNC_COPY.synced
  const Icon = s.icon
  return (
    <button type="button" onClick={onClick} title="Sync now" className={cx('flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-semibold hover:bg-sunken', s.tone)}>
      <Icon size={18} className={s.spin ? 'animate-spin' : undefined} aria-hidden="true" />
      <span className="truncate">{s.label}</span>
    </button>
  )
}

function SyncIcon({ state, onClick }) {
  const s = SYNC_COPY[state] || SYNC_COPY.synced
  return <IconButton icon={s.icon} label={`${s.label}. Sync now`} onClick={onClick} className={cx(s.tone, s.spin && '[&_svg]:animate-spin')} size={38} iconSize={18} />
}

function ScreenLoading() {
  return (
    <div className="flex items-center justify-center py-24 text-sm font-semibold text-muted">
      <Loader2 size={16} className="mr-2 animate-spin" aria-hidden="true" />
      Loading
    </div>
  )
}
