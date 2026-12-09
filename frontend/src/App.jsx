import { useEffect, useState, useMemo, useRef, useCallback } from 'react'
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts'
import {
  LayoutDashboard,
  WalletCards,
  Landmark,
  PieChart as PieIcon,
  TrendingUp,
  Settings,
  User,
  Sun,
  Moon,
  LockKeyhole,
  LogOut,
  Plus,
  Search,
  Bell,
  Calendar,
  Clock,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  ChevronDown,
  Camera,
  Activity,
  Menu,
  X,
  UserCheck,
  Loader2,
  Receipt,
  Cloud,
  CloudOff,
  CheckCircle2,
  AlertCircle,
  Info,
  RefreshCw
} from 'lucide-react'
import AuthGate from './components/AuthGate'
import HoldingsTab from './components/HoldingsTab'
import SavingsTab from './components/SavingsTab'
import AllocationTab from './components/AllocationTab'
import ExpenseTab from './components/ExpenseTab'
import ReportsTab from './components/ReportsTab'
import ProfileTab from './components/ProfileTab'
import HoldingModal from './components/HoldingModal'
import SavingsModal from './components/SavingsModal'
import {
  fmtINR,
  getTheme,
  saveTheme,
  loadUserData,
  saveUserData,
  clearLocalUserData,
  isLocalDirty,
  setLocalDirty,
  newId,
  createActivityRecord,
  getDaysRemaining,
  computeCashFlowSummary,
  computePortfolioSummary,
  todayLocal,
  toLocalDateString
} from './utils/storage'
import {
  onAuthChange,
  logoutUser,
  subscribeToPortfolio,
  pushPortfolio,
  updateAccountDisplayName,
  PortfolioTooLargeError
} from './utils/firebase'
import {
  applyLocalChange,
  mergePortfolios,
  emptyPortfolio,
  portfolioFingerprint,
  profileWithAccountDefaults
} from './utils/portfolioSync'

const PUSH_DEBOUNCE_MS = 1200

const navItems = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
  { id: 'holdings', label: 'Shares & Funds', icon: WalletCards },
  { id: 'savings', label: 'Savings & FDs', icon: Landmark },
  { id: 'allocation', label: 'Allocation', icon: PieIcon },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'reports', label: 'Reports', icon: TrendingUp },
  { id: 'profile', label: 'Profile', icon: User },
]

function initialTheme() {
  const stored = getTheme()
  if (stored) return stored
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function App() {
  const [currentUser, setCurrentUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [theme, setTheme] = useState(initialTheme)
  const [tab, setTab] = useState('dashboard')
  const [data, setData] = useState(emptyPortfolio)

  // Sync bookkeeping (refs so async callbacks always see the latest values)
  const dataRef = useRef(data)
  const uidRef = useRef(null)
  const cloudReadyRef = useRef(false) // first cloud snapshot received for this uid
  const pushTimerRef = useRef(null)
  const pushingRef = useRef(false)
  dataRef.current = data

  // Modals
  const [isHoldingModalOpen, setIsHoldingModalOpen] = useState(false)
  const [isSavingsModalOpen, setIsSavingsModalOpen] = useState(false)
  const [showAddMenu, setShowAddMenu] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')

  // Sync state: 'synced' | 'syncing' | 'offline' | 'error'
  const [syncState, setSyncState] = useState(() => (typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'synced'))

  // Toast notifications state
  const [toasts, setToasts] = useState([])

  function showToast(message, type = 'success') {
    const id = Date.now() + Math.random()
    setToasts((curr) => [...curr, { id, message, type }])
    setTimeout(() => {
      setToasts((curr) => curr.filter((t) => t.id !== id))
    }, 3500)
  }

  function dismissToast(id) {
    setToasts((curr) => curr.filter((t) => t.id !== id))
  }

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
      return true
    } catch (err) {
      console.warn('Cloud sync failed:', err)
      if (err instanceof PortfolioTooLargeError) {
        showToast('Cloud storage is almost full for this account. Export a backup and remove old expenses or the profile photo.', 'error')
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

        const hasContent = ['holdings', 'savings', 'expenses', 'income'].some((k) => withProfile[k].length > 0)
        const differsFromCloud = cloud ? portfolioFingerprint(merged) !== portfolioFingerprint(cloud) : hasContent
        if (differsFromCloud || isLocalDirty(currentUid)) {
          schedulePush()
        } else if (!pushingRef.current) {
          setSyncState('synced')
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
        showToast('Back online. Syncing your changes...', 'info')
        schedulePush()
      } else {
        setSyncState('synced')
      }
    }
    function handleOffline() {
      setSyncState('offline')
      showToast('You are offline. Changes are saved on this device and will sync automatically.', 'info')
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

  async function triggerManualSync() {
    if (!currentUser) return
    if (!navigator.onLine) {
      setSyncState('offline')
      showToast('You are offline. Changes are saved on this device and will sync later.', 'error')
      return
    }
    const ok = await pushNow({ manual: true })
    showToast(
      ok ? 'Everything is synced with the cloud.' : 'Sync failed. Your changes are safe on this device and will retry automatically.',
      ok ? 'success' : 'error'
    )
  }


  // Calculate high-level financial summary
  const summary = useMemo(() => computePortfolioSummary(data.holdings, data.savings), [data.holdings, data.savings])

  // Handlers for data manipulation
  function handleAddHolding(holding) {
    const activity = createActivityRecord('BUY', `Bought ${holding.name}`, `${holding.qty} units @ ${fmtINR(holding.buy)}`, holding.qty * holding.buy, 'Added', true)
    update((curr) => ({
      ...curr,
      holdings: [holding, ...curr.holdings],
      activities: [activity, ...(curr.activities || [])].slice(0, 20)
    }))
    showToast(`Added ${holding.name} to portfolio`)
  }

  function handleUpdateHoldingPrice(id, newPrice) {
    update((curr) => {
      const item = curr.holdings.find((h) => h.id === id)
      const activity = item
        ? createActivityRecord('UPDATE', `Updated ${item.name}`, `New price ${fmtINR(newPrice)}`, (item.qty || 0) * newPrice, 'Updated', true)
        : null

      return {
        ...curr,
        holdings: curr.holdings.map((h) => h.id === id ? { ...h, current: newPrice } : h),
        activities: activity ? [activity, ...(curr.activities || [])].slice(0, 20) : curr.activities
      }
    })
    showToast('Market price updated')
  }

  function handleUpdateHolding(updated) {
    update((curr) => ({
      ...curr,
      holdings: curr.holdings.map((h) => h.id === updated.id ? updated : h),
      activities: [
        createActivityRecord('UPDATE', `Edited ${updated.name}`, `Position modified`, updated.qty * updated.current, 'Updated', true),
        ...(curr.activities || [])
      ].slice(0, 20)
    }))
    showToast(`Updated position for ${updated.name}`)
  }

  function handleDeleteHolding(id) {
    const holdingName = data.holdings.find((h) => h.id === id)?.name || 'Position'
    update((curr) => {
      const item = curr.holdings.find((h) => h.id === id)
      const activity = item
        ? createActivityRecord('SELL', `Removed ${item.name}`, `${item.qty} units`, (item.qty || 0) * (item.current || 0), 'Deleted', false)
        : null

      return {
        ...curr,
        holdings: curr.holdings.filter((h) => h.id !== id),
        activities: activity ? [activity, ...(curr.activities || [])].slice(0, 20) : curr.activities
      }
    })
    showToast(`Deleted ${holdingName} from portfolio`, 'info')
  }

  function handleAddSavings(saving) {
    const activity = createActivityRecord('SAVINGS', `Added ${saving.name}`, `${saving.type}${saving.interest ? ` (${saving.interest}% p.a.)` : ''}`, saving.amount, 'Added', true)
    update((curr) => ({
      ...curr,
      savings: [saving, ...curr.savings],
      activities: [activity, ...(curr.activities || [])].slice(0, 20)
    }))
    showToast(`Registered ${saving.name}`)
  }

  function handleUpdateSaving(updated) {
    update((curr) => ({
      ...curr,
      savings: curr.savings.map((s) => s.id === updated.id ? updated : s),
      activities: [
        createActivityRecord('SAVINGS', `Edited ${updated.name}`, `${updated.type}`, updated.amount, 'Updated', true),
        ...(curr.activities || [])
      ].slice(0, 20)
    }))
    showToast(`Updated ${updated.name}`)
  }

  function handleDeleteSavings(id) {
    const savingName = data.savings.find((s) => s.id === id)?.name || 'Account'
    update((curr) => {
      const item = curr.savings.find((s) => s.id === id)
      const activity = item
        ? createActivityRecord('SAVINGS', `Closed ${item.name}`, `${item.type}`, item.amount, 'Closed', false)
        : null

      return {
        ...curr,
        savings: curr.savings.filter((s) => s.id !== id),
        activities: activity ? [activity, ...(curr.activities || [])].slice(0, 20) : curr.activities
      }
    })
    showToast(`Removed ${savingName}`, 'info')
  }

  // Expense Handlers
  function handleAddExpense(expense) {
    const activity = createActivityRecord(
      'EXPENSE',
      `Spent on ${expense.category}`,
      `${expense.description || expense.category} (${expense.paymentMethod || 'UPI'})`,
      expense.amount,
      'Logged',
      false
    )
    update((curr) => ({
      ...curr,
      expenses: [expense, ...(curr.expenses || [])],
      activities: [activity, ...(curr.activities || [])].slice(0, 20)
    }))
    showToast(`Logged ${expense.category} expense of ${fmtINR(expense.amount)}`)
  }

  function handleUpdateExpense(updated) {
    update((curr) => ({
      ...curr,
      expenses: (curr.expenses || []).map((e) => (e.id === updated.id ? updated : e))
    }))
    showToast(`Updated expense record`)
  }

  function handleDeleteExpense(id) {
    update((curr) => ({
      ...curr,
      expenses: (curr.expenses || []).filter((e) => e.id !== id)
    }))
    showToast('Expense record deleted', 'info')
  }

  // Income Handlers
  function handleAddIncome(inc) {
    const activity = createActivityRecord(
      'INCOME',
      `Received ${inc.category}`,
      inc.description || inc.category,
      inc.amount,
      'Received',
      true
    )
    update((curr) => ({
      ...curr,
      income: [inc, ...(curr.income || [])],
      activities: [activity, ...(curr.activities || [])].slice(0, 20)
    }))
    showToast(`Logged ${inc.category} income of ${fmtINR(inc.amount)}`)
  }

  function handleUpdateIncome(updated) {
    update((curr) => ({
      ...curr,
      income: (curr.income || []).map((i) => (i.id === updated.id ? updated : i))
    }))
    showToast('Income record updated')
  }

  function handleDeleteIncome(id) {
    update((curr) => ({
      ...curr,
      income: (curr.income || []).filter((i) => i.id !== id)
    }))
    showToast('Income record deleted', 'info')
  }

  function handleTakeSnapshot() {
    const now = new Date()
    const today = todayLocal()
    const dateLabel = now.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })
    const newSnapshot = {
      id: newId(),
      timestamp: now.getTime(),
      day: today, // full YYYY-MM-DD so "Nov 18" this year never replaces last year's
      date: dateLabel,
      netWorth: summary.netWorth,
      invested: summary.invested,
      current: summary.current,
      savings: summary.savings
    }
    update((curr) => {
      // one snapshot per calendar day: replace today's, keep every other day
      const filteredHistory = (curr.history || []).filter(
        (h) => (h.day || (h.timestamp ? toLocalDateString(new Date(h.timestamp)) : '')) !== today
      )
      return {
        ...curr,
        history: [...filteredHistory, newSnapshot].slice(-60),
        activities: [
          createActivityRecord('SNAPSHOT', 'Portfolio Snapshot', `Captured Net Worth: ${fmtINR(summary.netWorth)}`, summary.netWorth, 'Saved', true),
          ...(curr.activities || [])
        ].slice(0, 20)
      }
    })
    showToast('Daily net worth snapshot recorded')
  }

  function handleUpdateProfile(newProfile) {
    update((curr) => ({
      ...curr,
      profile: { ...(curr.profile || {}), ...newProfile }
    }))
    if (newProfile.name && newProfile.name !== currentUser?.displayName) {
      updateAccountDisplayName(newProfile.name)
    }
    showToast('Profile information updated')
  }

  /** Replaces all data (backup import). Goes through update() so it syncs correctly. */
  function handleReplaceAllData(imported) {
    update((curr) => ({ ...imported, deleted: curr.deleted || {} }))
  }

  /** Deletes every record for this account on all devices (profile is kept). */
  function handleResetAll() {
    update((curr) => ({ ...emptyPortfolio(), profile: curr.profile, deleted: curr.deleted || {} }))
    showToast('All portfolio records deleted', 'info')
  }

  async function handleLogout() {
    const uid = currentUser?.uid
    if (uid && isLocalDirty(uid)) {
      const ok = await pushNow({ manual: true })
      if (!ok && !window.confirm('Some changes have not reached the cloud yet (you may be offline). Signing out will remove them from this device. Sign out anyway?')) {
        return
      }
    }
    clearTimeout(pushTimerRef.current)
    uidRef.current = null
    if (uid) clearLocalUserData(uid)
    await logoutUser()
    setCurrentUser(null)
    setTab('dashboard')
  }

  // Initial Authentication Splash Screen
  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#f8f9fa] dark:bg-[#0d0f14] flex items-center justify-center p-4">
        <div className="flex flex-col items-center gap-4 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-600 to-amber-500 font-heading text-2xl font-extrabold text-white shadow-xl shadow-orange-500/30 animate-pulse">
            P<span className="text-amber-200">·</span>
          </div>
          <div>
            <p className="font-heading text-sm font-bold text-gray-900 dark:text-white">
              Portfolio CRM
            </p>
            <p className="text-xs text-gray-400 mt-0.5 flex items-center justify-center gap-1.5">
              <Loader2 size={13} className="animate-spin text-orange-500" />
              <span>Verifying secure session...</span>
            </p>
          </div>
        </div>
      </div>
    )
  }

  // If user is not authenticated, display the redesigned AuthGate
  if (!currentUser) {
    return (
      <AuthGate
        onUnlock={(user) => setCurrentUser(user)}
        theme={theme}
        onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      />
    )
  }

  const userName = data.profile?.name || currentUser.displayName || currentUser.email?.split('@')[0] || 'Investor'
  const userInitials = (userName || 'U').slice(0, 2).toUpperCase()

  // Dynamic greeting based on current local hour
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const todayFormatted = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  })

  return (
    <div className="min-h-screen bg-[#f8f9fa] dark:bg-[#0d0f14] text-[#0f172a] dark:text-[#f8fafc] flex flex-col md:flex-row">
      {/* ========================================================= */}
      {/* DESKTOP SIDEBAR                                          */}
      {/* ========================================================= */}
      <aside className="hidden md:flex w-64 flex-col justify-between border-r border-gray-200 bg-white p-5 dark:border-gray-800 dark:bg-[#181b22] fixed inset-y-0 left-0 z-30">
        <div>
          {/* Logo Branding */}
          <div className="flex items-center gap-3 px-2 py-3 mb-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-tr from-orange-600 to-amber-500 font-heading text-lg font-extrabold text-white shadow-md shadow-orange-500/25">
              P<span className="text-amber-200">·</span>
            </div>
            <div>
              <h1 className="font-heading font-extrabold text-base tracking-tight text-gray-900 dark:text-white">
                Portfolio CRM
              </h1>
              <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wider">
                Private Wealth
              </p>
            </div>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5" aria-label="Main Navigation">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = tab === id
              return (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-3 text-sm font-semibold transition-all duration-150 ${
                    active
                      ? 'bg-orange-500 text-white shadow-md shadow-orange-500/25'
                      : 'text-gray-600 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800/60 dark:hover:text-gray-200'
                  }`}
                >
                  <Icon size={19} className={active ? 'text-white' : 'text-gray-500 dark:text-gray-400'} />
                  <span>{label}</span>
                </button>
              )
            })}
          </nav>
        </div>

        {/* Sidebar Bottom Controls */}
        <div className="space-y-2 border-t border-gray-100 pt-4 dark:border-gray-800">
          <div className="flex items-center justify-between rounded-xl bg-gray-50 p-2 dark:bg-gray-800/40">
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              title="Toggle light / dark mode"
            >
              {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-gray-600" />}
              <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>
            <button
              onClick={handleLogout}
              className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400 transition-colors"
              title="Sign out of your account"
            >
              <LogOut size={16} />
            </button>
          </div>

          {/* User Profile Mini Bar */}
          <div
            onClick={() => setTab('profile')}
            className="flex items-center gap-3 px-2 py-2 rounded-xl cursor-pointer hover:bg-gray-50 dark:hover:bg-gray-800/40 transition-colors"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gray-900 to-gray-700 font-heading font-bold text-xs text-white overflow-hidden">
              {data.profile?.avatar ? (
                <img src={data.profile.avatar} alt={userName} className="h-full w-full object-cover" />
              ) : (
                userInitials
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-heading font-bold text-xs text-gray-900 dark:text-white truncate">
                {userName}
              </p>
              <p className="text-[10px] text-gray-400 truncate">
                {currentUser.email || 'Authenticated'}
              </p>
            </div>
          </div>
        </div>
      </aside>

      {/* ========================================================= */}
      {/* MAIN CONTENT AREA                                         */}
      {/* ========================================================= */}
      <div className="flex-1 md:ml-64 flex flex-col min-h-screen pb-20 md:pb-8">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-gray-200/80 bg-white/90 px-4 md:px-8 backdrop-blur-md dark:border-gray-800/80 dark:bg-[#181b22]/90">
          {/* Mobile Brand */}
          <div className="flex items-center gap-2.5 md:hidden">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-tr from-orange-600 to-amber-500 font-heading font-bold text-sm text-white">
              P
            </div>
            <span className="font-heading font-extrabold text-base tracking-tight text-gray-900 dark:text-white">
              Portfolio
            </span>
          </div>

          {/* Desktop Search */}
          <div className="hidden md:flex items-center relative w-72">
            <Search size={15} className="absolute left-3 text-gray-400" />
            <input
              type="text"
              placeholder="Search assets, FDs, notes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="crm-input pl-9 text-xs py-1.5"
            />
          </div>

          {/* Right Header Actions */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Live Cloud Sync Status Badge */}
            <button
              type="button"
              onClick={triggerManualSync}
              className="flex items-center text-xs font-semibold transition-all duration-150 rounded-full focus:outline-none"
              title="Click to force cloud synchronization"
            >
              {syncState === 'synced' && (
                <span className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 px-2.5 py-1.5 rounded-full transition-colors">
                  <Cloud size={13} className="text-emerald-500" />
                  <span className="hidden sm:inline">Cloud Synced</span>
                </span>
              )}
              {syncState === 'syncing' && (
                <span className="inline-flex items-center gap-1.5 text-orange-600 dark:text-orange-400 bg-orange-50 dark:bg-orange-950/40 px-2.5 py-1.5 rounded-full">
                  <Loader2 size={13} className="animate-spin text-orange-500" />
                  <span className="hidden sm:inline">Syncing...</span>
                </span>
              )}
              {syncState === 'offline' && (
                <span className="inline-flex items-center gap-1.5 text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1.5 rounded-full">
                  <CloudOff size={13} className="text-amber-500" />
                  <span className="hidden sm:inline">Offline</span>
                </span>
              )}
              {syncState === 'error' && (
                <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 px-2.5 py-1.5 rounded-full transition-colors">
                  <AlertCircle size={13} className="text-red-500" />
                  <span className="hidden sm:inline">Sync Failed</span>
                </span>
              )}
            </button>

            {/* Quick Add Button with dropdown */}
            <div className="relative">
              <button
                onClick={() => setShowAddMenu(!showAddMenu)}
                className="btn-primary text-xs py-2 px-3.5 sm:px-4"
              >
                <Plus size={15} />
                <span className="hidden sm:inline">Add Asset</span>
                <ChevronDown size={13} className="opacity-75" />
              </button>

              {showAddMenu && (
                <div
                  className="absolute right-0 mt-2 w-48 rounded-2xl border border-gray-200 bg-white p-1.5 shadow-xl dark:border-gray-800 dark:bg-[#181b22] z-50"
                  onClick={() => setShowAddMenu(false)}
                >
                  <button
                    onClick={() => setIsHoldingModalOpen(true)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-orange-50 hover:text-orange-600 dark:text-gray-300 dark:hover:bg-orange-950/30 dark:hover:text-orange-400"
                  >
                    <WalletCards size={15} />
                    <span>Shares &amp; Funds</span>
                  </button>
                  <button
                    onClick={() => setIsSavingsModalOpen(true)}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-orange-50 hover:text-orange-600 dark:text-gray-300 dark:hover:bg-orange-950/30 dark:hover:text-orange-400"
                  >
                    <Landmark size={15} />
                    <span>Savings or FD</span>
                  </button>
                </div>
              )}
            </div>

            {/* Mobile Theme toggle */}
            <button
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300"
              aria-label="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            {/* Mobile Logout Button */}
            <button
              onClick={handleLogout}
              className="md:hidden flex h-9 w-9 items-center justify-center rounded-xl bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300 hover:text-red-600"
              aria-label="Sign out"
            >
              <LogOut size={16} />
            </button>

            {/* Desktop User Avatar */}
            <div
              onClick={() => setTab('profile')}
              className="hidden md:flex items-center gap-2 pl-3 border-l border-gray-200 dark:border-gray-800 cursor-pointer"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-gray-900 to-gray-700 font-heading font-bold text-xs text-white overflow-hidden">
                {data.profile?.avatar ? (
                  <img src={data.profile.avatar} alt={userName} className="h-full w-full object-cover" />
                ) : (
                  userInitials
                )}
              </div>
            </div>
          </div>
        </header>

        {/* Page Content View */}
        <main className="flex-1 p-4 md:p-8 max-w-[1560px] mx-auto w-full">
          {tab === 'dashboard' && (
            <DashboardOverview
              summary={summary}
              holdings={data.holdings}
              savings={data.savings}
              activities={data.activities || []}
              history={data.history || []}
              expenses={data.expenses || []}
              income={data.income || []}
              userName={userName}
              greeting={greeting}
              todayFormatted={todayFormatted}
              onAddHolding={() => setIsHoldingModalOpen(true)}
              onAddSavings={() => setIsSavingsModalOpen(true)}
              onTakeSnapshot={handleTakeSnapshot}
              onNavigate={setTab}
            />
          )}

          {tab === 'holdings' && (
            <HoldingsTab
              holdings={data.holdings}
              onAdd={handleAddHolding}
              onUpdatePrice={handleUpdateHoldingPrice}
              onUpdateHolding={handleUpdateHolding}
              onDelete={handleDeleteHolding}
            />
          )}

          {tab === 'savings' && (
            <SavingsTab
              savings={data.savings}
              onAdd={handleAddSavings}
              onUpdateSaving={handleUpdateSaving}
              onDelete={handleDeleteSavings}
            />
          )}

          {tab === 'allocation' && (
            <AllocationTab
              holdings={data.holdings}
              savings={data.savings}
            />
          )}

          {tab === 'expenses' && (
            <ExpenseTab
              expenses={data.expenses || []}
              income={data.income || []}
              onAddExpense={handleAddExpense}
              onUpdateExpense={handleUpdateExpense}
              onDeleteExpense={handleDeleteExpense}
              onAddIncome={handleAddIncome}
              onUpdateIncome={handleUpdateIncome}
              onDeleteIncome={handleDeleteIncome}
            />
          )}

          {tab === 'reports' && (
            <ReportsTab
              holdings={data.holdings}
              savings={data.savings}
            />
          )}

          {(tab === 'profile' || tab === 'settings') && (
            <ProfileTab
              data={data}
              onReplaceAllData={handleReplaceAllData}
              onResetAll={handleResetAll}
              onUpdateProfile={handleUpdateProfile}
              onLogout={handleLogout}
              currentUser={currentUser}
              theme={theme}
              onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            />
          )}
        </main>
      </div>

      {/* ========================================================= */}
      {/* MOBILE BOTTOM NAVIGATION BAR                              */}
      {/* ========================================================= */}
      <nav className="md:hidden mobile-bottom-nav" aria-label="Mobile Navigation">
        {navItems
          .filter((item) => ['dashboard', 'holdings', 'savings', 'allocation', 'expenses'].includes(item.id))
          .map(({ id, label, icon: Icon }) => {
            const active = tab === id
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                className={`mobile-nav-item ${active ? 'active' : ''}`}
              >
                <Icon size={19} />
                <span>{label}</span>
              </button>
            )
          })}
        <button
          onClick={() => setTab('profile')}
          className={`mobile-nav-item ${tab === 'profile' || tab === 'settings' ? 'active' : ''}`}
        >
          <User size={19} />
          <span>Profile</span>
        </button>
      </nav>

      {/* Global Modals for Add Positions */}
      <HoldingModal
        isOpen={isHoldingModalOpen}
        onClose={() => setIsHoldingModalOpen(false)}
        onSave={handleAddHolding}
      />
      <SavingsModal
        isOpen={isSavingsModalOpen}
        onClose={() => setIsSavingsModalOpen(false)}
        onSave={handleAddSavings}
      />

      {/* Fixed Toast Notifications Container */}
      {toasts.length > 0 && (
        <aside
          aria-label="Notifications"
          className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0"
        >
          {toasts.map((toast) => {
            const isSuccess = toast.type === 'success'
            const isError = toast.type === 'error'
            const isInfo = toast.type === 'info'

            return (
              <div
                key={toast.id}
                role="status"
                className={`pointer-events-auto flex items-center justify-between gap-3 px-4 py-3 rounded-xl shadow-xl border backdrop-blur-md transition-all duration-200 ${
                  isSuccess
                    ? 'bg-emerald-950/90 border-emerald-500/30 text-emerald-200'
                    : isError
                    ? 'bg-rose-950/90 border-rose-500/30 text-rose-200'
                    : 'bg-gray-900/90 border-gray-700/60 text-gray-200'
                }`}
              >
                <div className="flex items-center gap-2.5 text-xs font-medium leading-relaxed">
                  {isSuccess && <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />}
                  {isError && <AlertCircle size={16} className="text-rose-400 shrink-0" />}
                  {isInfo && <Info size={16} className="text-blue-400 shrink-0" />}
                  <span>{toast.message}</span>
                </div>
                <button
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="text-gray-400 hover:text-white transition-colors p-1 rounded-lg hover:bg-white/10 shrink-0"
                >
                  <X size={14} />
                </button>
              </div>
            )
          })}
        </aside>
      )}
    </div>
  )
}

/**
 * ====================================================================
 * DASHBOARD OVERVIEW COMPONENT (Desktop & Mobile Optimized)
 * ====================================================================
 */
function DashboardOverview({
  summary,
  holdings,
  savings,
  activities,
  history,
  expenses = [],
  income = [],
  userName,
  greeting,
  todayFormatted,
  onAddHolding,
  onAddSavings,
  onTakeSnapshot,
  onNavigate
}) {
  const [chartPeriod, setChartPeriod] = useState('ALL')
  const isPositive = summary.gain >= 0

  // Monthly Cash Flow for Overview (current month)
  const monthlyCashFlow = useMemo(() => {
    return computeCashFlowSummary(income, expenses, 'This Month')
  }, [income, expenses])

  // Asset allocation categories for donut
  const allocation = useMemo(() => {
    const list = []
    const stockVal = holdings.filter((h) => h.type === 'Stock').reduce((s, h) => s + (h.qty * h.current), 0)
    const mfVal = holdings.filter((h) => h.type === 'Mutual Fund').reduce((s, h) => s + (h.qty * h.current), 0)
    const otherHoldingsVal = holdings.filter((h) => !['Stock', 'Mutual Fund'].includes(h.type)).reduce((s, h) => s + (h.qty * h.current), 0)
    const savingsVal = savings.reduce((s, item) => s + (item.amount || 0), 0)

    if (stockVal > 0) list.push({ name: 'Stocks', value: stockVal, color: '#f97316' })
    if (mfVal > 0) list.push({ name: 'Mutual Funds', value: mfVal, color: '#fb923c' })
    if (savingsVal > 0) list.push({ name: 'Savings & FDs', value: savingsVal, color: '#10b981' })
    if (otherHoldingsVal > 0) list.push({ name: 'Other Assets', value: otherHoldingsVal, color: '#64748b' })

    return list
  }, [holdings, savings])

  // Performance chart timeline: uses actual recorded snapshots or buy dates
  const timelineData = useMemo(() => {
    if (history && history.length >= 2) {
      return history.map((item) => ({
        label: item.date,
        value: item.netWorth,
        invested: item.invested
      }))
    }

    // Baseline fallback representing the user's current baseline portfolio
    return [
      { label: 'Start', value: summary.invested + summary.savings, invested: summary.invested },
      { label: 'Current', value: summary.netWorth, invested: summary.invested }
    ]
  }, [history, summary])

  // Upcoming FD Maturities (next 60 days)
  const upcomingMaturities = useMemo(() => {
    return savings
      .filter((s) => s.maturity)
      .map((s) => ({
        ...s,
        daysRemaining: getDaysRemaining(s.maturity)
      }))
      .sort((a, b) => (a.daysRemaining ?? 9999) - (b.daysRemaining ?? 9999))
      .slice(0, 3)
  }, [savings])

  // Top positions preview
  const topHoldings = useMemo(() => {
    return [...holdings]
      .sort((a, b) => (b.qty * b.current) - (a.qty * a.current))
      .slice(0, 4)
  }, [holdings])

  return (
    <div className="space-y-6">
      {/* Top Greeting & Date Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400">
            {todayFormatted}
          </p>
          <h2 className="font-heading text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-900 dark:text-white mt-0.5">
            {greeting}, {userName}
          </h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Here is your live personal wealth and asset overview.
          </p>
        </div>

        {/* Snapshot / Quick Action Buttons */}
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            onClick={onTakeSnapshot}
            className="btn-secondary text-xs py-2 px-3"
            title="Save a historical snapshot of your net worth today"
          >
            <Camera size={14} />
            <span>Record Snapshot</span>
          </button>
          <button
            onClick={onAddHolding}
            className="btn-primary text-xs py-2 px-3.5"
          >
            <Plus size={14} />
            <span>+ Position</span>
          </button>
        </div>
      </div>

      {/* ========================================================= */}
      {/* ROW 1: HERO NET WORTH CARD + STAT CARDS                  */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Total Net Worth Hero Card */}
        <div className="crm-card-hero p-6 lg:col-span-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-widest text-gray-300">
                Total Net Worth
              </span>
              <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                INR (₹)
              </span>
            </div>
            <div className="mt-4">
              <span className="font-heading text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                {fmtINR(summary.netWorth)}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-2">
              <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-bold ${
                isPositive ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
              }`}>
                {isPositive ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
                {isPositive ? '+' : ''}{fmtINR(summary.gain)} ({isPositive ? '+' : ''}{summary.gainPercent.toFixed(1)}%)
              </span>
              <span className="text-xs text-gray-400">all-time returns</span>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between text-xs text-gray-300">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-gray-400 block">Invested Market</span>
              <strong className="font-heading font-bold text-white text-sm">{fmtINR(summary.invested)}</strong>
            </div>
            <div>
              <span className="text-[10px] uppercase tracking-wider text-gray-400 block">Liquid &amp; FDs</span>
              <strong className="font-heading font-bold text-white text-sm">{fmtINR(summary.savings)}</strong>
            </div>
            <button
              onClick={() => onNavigate('allocation')}
              className="flex items-center gap-1 text-orange-400 hover:text-orange-300 font-semibold"
            >
              <span>View mix</span>
              <ChevronRight size={14} />
            </button>
          </div>
        </div>

        {/* 3 Companion Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 lg:col-span-7">
          <div className="crm-card p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span className="font-bold uppercase tracking-wider">Invested Capital</span>
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
                  <WalletCards size={15} />
                </div>
              </div>
              <p className="font-heading font-extrabold text-2xl text-gray-900 dark:text-white mt-3">
                {fmtINR(summary.invested)}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 text-xs text-gray-500">
              <span>{holdings.length} active positions</span>
            </div>
          </div>

          <div className="crm-card p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span className="font-bold uppercase tracking-wider">Current Holdings</span>
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-400">
                  <TrendingUp size={15} />
                </div>
              </div>
              <p className="font-heading font-extrabold text-2xl text-gray-900 dark:text-white mt-3">
                {fmtINR(summary.current)}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 flex items-center justify-between text-xs">
              <span className="text-gray-500">Unrealized P&amp;L</span>
              <span className={`font-bold ${isPositive ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                {isPositive ? '+' : ''}{fmtINR(summary.gain)}
              </span>
            </div>
          </div>

          <div className="crm-card p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-gray-500 dark:text-gray-400">
                <span className="font-bold uppercase tracking-wider">Savings &amp; FDs</span>
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
                  <Landmark size={15} />
                </div>
              </div>
              <p className="font-heading font-extrabold text-2xl text-gray-900 dark:text-white mt-3">
                {fmtINR(summary.savings)}
              </p>
            </div>
            <div className="mt-4 pt-3 border-t border-gray-100 dark:border-gray-800 text-xs text-gray-500">
              <span>{savings.length} accounts &amp; deposits</span>
            </div>
          </div>
        </div>
      </div>

      {/* ========================================================= */}
      {/* MONTHLY CASH FLOW SUMMARY SECTION                         */}
      {/* ========================================================= */}
      <section className="crm-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 mb-4 border-b border-gray-100 dark:border-gray-800 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-orange-50 text-orange-600 dark:bg-orange-950/40 dark:text-orange-400">
              <Receipt size={16} />
            </div>
            <div>
              <h3 className="font-heading text-sm font-bold text-gray-900 dark:text-white">
                Monthly Cash Flow
              </h3>
              <p className="text-[11px] text-gray-400">
                Income inflows, living expenses, and cash savings rate for this month
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('expenses')}
            className="flex items-center gap-1 text-xs font-semibold text-orange-600 hover:text-orange-500 dark:text-orange-400 self-start sm:self-auto"
          >
            <span>View Expenses</span>
            <ChevronRight size={14} />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
              Monthly Income
            </span>
            <p className="font-heading font-extrabold text-lg text-emerald-600 dark:text-emerald-400">
              {fmtINR(monthlyCashFlow.totalIncome)}
            </p>
            <span className="text-[11px] text-gray-400 mt-0.5 block">
              {monthlyCashFlow.filteredIncome.length} recorded inflows
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
              Monthly Expenses
            </span>
            <p className="font-heading font-extrabold text-lg text-red-600 dark:text-red-400">
              {fmtINR(monthlyCashFlow.totalExpenses)}
            </p>
            <span className="text-[11px] text-gray-400 mt-0.5 block">
              {monthlyCashFlow.filteredExpenses.length} transactions
            </span>
          </div>

          <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-gray-800/40 border border-gray-100 dark:border-gray-800">
            <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400 block mb-1">
              Net Cash Flow
            </span>
            <p
              className={`font-heading font-extrabold text-lg ${
                monthlyCashFlow.remainingBalance >= 0
                  ? 'text-gray-900 dark:text-white'
                  : 'text-red-600 dark:text-red-400'
              }`}
            >
              {fmtINR(monthlyCashFlow.remainingBalance)}
            </p>
            <span className="text-[11px] text-gray-400 mt-0.5 block">
              {monthlyCashFlow.totalIncome > 0
                ? `${monthlyCashFlow.savingsRate.toFixed(1)}% savings rate`
                : 'No income recorded this month'}
            </span>
          </div>
        </div>
      </section>

      {/* ========================================================= */}
      {/* ROW 2: PERFORMANCE CHART + ASSET ALLOCATION DONUT         */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Performance Chart Card */}
        <section className="crm-card p-6 lg:col-span-7">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
            <div>
              <h3 className="font-heading font-bold text-base text-gray-900 dark:text-white">
                Portfolio Performance
              </h3>
              <p className="text-xs text-gray-400">
                {history.length >= 2 ? 'Net worth progression over time' : 'Current portfolio baseline (Record daily snapshots to track trend)'}
              </p>
            </div>

            {/* Date Range Selector */}
            <div className="flex items-center gap-1 rounded-xl bg-gray-100 p-1 dark:bg-gray-800 self-start sm:self-auto">
              {['1M', '3M', '6M', '1Y', 'ALL'].map((period) => (
                <button
                  key={period}
                  onClick={() => setChartPeriod(period)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-all ${
                    chartPeriod === period
                      ? 'bg-white text-orange-600 shadow-sm dark:bg-gray-700 dark:text-orange-400'
                      : 'text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white'
                  }`}
                >
                  {period}
                </button>
              ))}
            </div>
          </div>

          {holdings.length === 0 && savings.length === 0 ? (
            <div className="h-64 w-full flex flex-col items-center justify-center text-center p-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 dark:bg-gray-800 text-gray-400 mb-3">
                <TrendingUp size={24} />
              </div>
              <h4 className="font-heading font-bold text-sm text-gray-800 dark:text-gray-200">
                No performance history yet
              </h4>
              <p className="text-xs text-gray-400 mt-1 max-w-sm">
                Add your first investment position or deposit to start tracking portfolio growth.
              </p>
              <button
                onClick={onAddHolding}
                className="btn-primary text-xs py-2 px-4 mt-4 font-bold"
              >
                + Add Investment
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={timelineData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
                  <defs>
                    <linearGradient id="orangeTrend" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f97316" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#f97316" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: '#888' }}
                  />
                  <YAxis
                    tickFormatter={(val) => `₹${(val / 1000).toFixed(0)}k`}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: '#888' }}
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    formatter={(value) => [fmtINR(value), 'Portfolio Value']}
                    contentStyle={{
                      backgroundColor: 'rgba(17, 24, 39, 0.9)',
                      borderRadius: '12px',
                      border: 'none',
                      color: '#fff',
                      fontSize: '12px'
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="value"
                    stroke="#f97316"
                    strokeWidth={2.5}
                    fillOpacity={1}
                    fill="url(#orangeTrend)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        {/* Asset Allocation Donut Card */}
        <section className="crm-card p-6 lg:col-span-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h3 className="font-heading font-bold text-base text-gray-900 dark:text-white">
                Asset Allocation
              </h3>
              <p className="text-xs text-gray-400">Total distribution</p>
            </div>
            <button
              onClick={() => onNavigate('allocation')}
              className="text-xs font-semibold text-orange-600 hover:text-orange-500 dark:text-orange-400 flex items-center gap-1"
            >
              <span>Details</span>
              <ArrowUpRight size={13} />
            </button>
          </div>

          {allocation.length > 0 ? (
            <>
              <div className="flex items-center justify-center my-auto py-2">
                <div className="relative h-48 w-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={allocation}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={55}
                        outerRadius={75}
                        paddingAngle={3}
                        stroke="none"
                      >
                        {allocation.map((entry, index) => (
                          <Cell key={`cell-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-gray-400">Total</span>
                    <span className="font-heading font-extrabold text-sm text-gray-900 dark:text-white">
                      {fmtINR(summary.netWorth, { compact: true })}
                    </span>
                  </div>
                </div>
              </div>

              <div className="mt-4 space-y-2 border-t border-gray-100 pt-3 dark:border-gray-800">
                {allocation.map((item) => {
                  const pct = summary.netWorth > 0 ? (item.value / summary.netWorth) * 100 : 0
                  return (
                    <div key={item.name} className="flex items-center justify-between text-xs">
                      <div className="flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                        <span className="text-gray-600 dark:text-gray-300 font-medium">{item.name}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <strong className="font-heading text-gray-900 dark:text-white">{fmtINR(item.value)}</strong>
                        <span className="text-gray-400 text-[11px]">({pct.toFixed(0)}%)</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </>
          ) : (
            <div className="my-auto py-12 flex flex-col items-center justify-center text-center p-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gray-100 dark:bg-gray-800 text-gray-400 mb-3">
                <PieIcon size={24} />
              </div>
              <h4 className="font-heading font-bold text-sm text-gray-800 dark:text-gray-200">
                No portfolio allocation yet
              </h4>
              <p className="text-xs text-gray-400 mt-1 max-w-xs">
                Add shares, mutual funds, or deposits to view your asset diversification.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* ========================================================= */}
      {/* ROW 3: TOP HOLDINGS + UPCOMING MATURITIES + RECENT LOG    */}
      {/* ========================================================= */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Top Holdings Widget */}
        <section className="crm-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-heading font-bold text-sm text-gray-900 dark:text-white">
              Top Holdings
            </h3>
            <button
              onClick={() => onNavigate('holdings')}
              className="text-xs font-semibold text-orange-600 hover:text-orange-500 dark:text-orange-400"
            >
              View all ({holdings.length})
            </button>
          </div>

          <div className="space-y-2.5">
            {topHoldings.map((h) => {
              const val = h.qty * h.current
              const invested = h.qty * h.buy
              const pnl = val - invested
              const pos = pnl >= 0

              return (
                <div key={h.id} className="flex items-center justify-between rounded-xl bg-gray-50 p-2.5 dark:bg-gray-800/40 text-xs">
                  <div>
                    <strong className="font-heading font-bold text-gray-900 dark:text-white block">
                      {h.name}
                    </strong>
                    <span className="text-[10px] text-gray-400">{h.qty} units · {h.type}</span>
                  </div>
                  <div className="text-right">
                    <strong className="font-heading font-bold text-gray-900 dark:text-white block">
                      {fmtINR(val)}
                    </strong>
                    <span className={`font-semibold text-[11px] ${pos ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'}`}>
                      {pos ? '+' : ''}{fmtINR(pnl)}
                    </span>
                  </div>
                </div>
              )
            })}
            {topHoldings.length === 0 && (
              <p className="py-6 text-center text-xs text-gray-400">No holdings yet</p>
            )}
          </div>
        </section>

        {/* Upcoming FD Maturities Widget */}
        <section className="crm-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-heading font-bold text-sm text-gray-900 dark:text-white">
              Upcoming Maturities
            </h3>
            <button
              onClick={() => onNavigate('savings')}
              className="text-xs font-semibold text-orange-600 hover:text-orange-500 dark:text-orange-400"
            >
              View FDs
            </button>
          </div>

          <div className="space-y-2.5">
            {upcomingMaturities.map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded-xl bg-gray-50 p-2.5 dark:bg-gray-800/40 text-xs">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-orange-100 text-orange-600 dark:bg-orange-950/50 dark:text-orange-400">
                    <Clock size={15} />
                  </div>
                  <div>
                    <strong className="font-heading font-bold text-gray-900 dark:text-white block">
                      {item.name}
                    </strong>
                    <span className="text-[10px] text-gray-400">{fmtINR(item.amount)}</span>
                  </div>
                </div>
                <div>
                  {item.daysRemaining !== null ? (
                    <span className={item.daysRemaining <= 30 ? (item.daysRemaining < 0 ? 'badge-red' : 'badge-orange') : 'badge-neutral'}>
                      {item.daysRemaining < 0 ? 'Matured' : `${item.daysRemaining}d left`}
                    </span>
                  ) : (
                    <span className="badge-neutral">Active</span>
                  )}
                </div>
              </div>
            ))}
            {upcomingMaturities.length === 0 && (
              <p className="py-6 text-center text-xs text-gray-400">No upcoming maturities scheduled</p>
            )}
          </div>
        </section>

        {/* Real Activity & Transaction Feed */}
        <section className="crm-card p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-heading font-bold text-sm text-gray-900 dark:text-white">
              Recent Activity
            </h3>
            <span className="text-xs text-gray-400">Audit trail</span>
          </div>

          <div className="space-y-2.5">
            {activities.slice(0, 4).map((act) => (
              <div key={act.id} className="flex items-center justify-between border-b border-gray-100 pb-2 last:border-none last:pb-0 dark:border-gray-800 text-xs">
                <div>
                  <strong className="font-heading font-bold text-gray-900 dark:text-white block">
                    {act.title}
                  </strong>
                  <span className="text-[10px] text-gray-400">{act.subtitle}</span>
                </div>
                <div className="text-right">
                  <span className={act.positive ? 'badge-green text-[10px]' : 'badge-neutral text-[10px]'}>
                    {act.status}
                  </span>
                </div>
              </div>
            ))}
            {activities.length === 0 && (
              <p className="py-6 text-center text-xs text-gray-400">Activity log will record your actions</p>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}