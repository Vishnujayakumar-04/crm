import React, { useState, useEffect, useRef } from 'react'
import {
  StyleSheet,
  View,
  Text,
  SafeAreaView,
  StatusBar,
  ActivityIndicator,
  TouchableOpacity,
  Alert
} from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  onMobileAuthChange,
  logoutMobile,
  subscribeToPortfolio,
  pushPortfolio,
  updateAccountDisplayName,
  PortfolioTooLargeError
} from './src/firebaseConfig'
import {
  applyLocalChange,
  mergePortfolios,
  emptyPortfolio,
  normalizePortfolio,
  portfolioFingerprint,
  profileWithAccountDefaults,
  newId
} from './src/utils/portfolioSync'
import AuthScreen from './src/screens/AuthScreen'
import DashboardScreen from './src/screens/DashboardScreen'
import HoldingsScreen from './src/screens/HoldingsScreen'
import SavingsScreen from './src/screens/SavingsScreen'
import AllocationScreen from './src/screens/AllocationScreen'
import ExpensesScreen from './src/screens/ExpensesScreen'
import SettingsScreen from './src/screens/SettingsScreen'
import {
  LayoutDashboard,
  TrendingUp,
  Landmark,
  PieChart,
  Receipt,
  User as UserIcon
} from 'lucide-react-native'

const PUSH_DEBOUNCE_MS = 1200
const RETRY_INTERVAL_MS = 30000
const cacheKey = (uid) => `portfolio_${uid}`
const dirtyKey = (uid) => `portfolio_${uid}_dirty`

function activity(type, title, subtitle, amount, status, positive) {
  return {
    id: newId(),
    timestamp: Date.now(),
    type,
    title,
    subtitle,
    amount: Number(amount) || 0,
    status,
    positive
  }
}

export default function App() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [currentTab, setCurrentTab] = useState('Dashboard')
  const [portfolio, setPortfolio] = useState(emptyPortfolio)
  const [refreshing, setRefreshing] = useState(false)
  // 'synced' | 'syncing' | 'offline' | 'error'
  const [syncState, setSyncState] = useState('synced')

  // Sync bookkeeping (refs so async callbacks always see the latest values)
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
      return true
    } catch (err) {
      console.warn('Cloud sync failed:', err)
      if (err instanceof PortfolioTooLargeError) {
        Alert.alert('Cloud storage almost full', 'Export a backup from the web app and remove old expenses or the profile photo.')
      }
      setSyncState('error')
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
  function updatePortfolio(updater) {
    const uid = uidRef.current
    if (!uid) return
    setPortfolio((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater
      return applyLocalChange(prev, next)
    })
    setDirty(uid, true)
    schedulePush()
  }

  // Auth state
  useEffect(() => {
    const unsubscribe = onMobileAuthChange((firebaseUser) => {
      setUser(firebaseUser)
      setAuthLoading(false)
    })
    return () => unsubscribe()
  }, [])

  // Load this user's cache, then subscribe to live cloud changes
  const currentUid = user?.uid || null
  useEffect(() => {
    let cancelled = false
    let unsubscribe = () => {}
    clearTimeout(pushTimerRef.current)
    uidRef.current = currentUid
    cloudReadyRef.current = false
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
        const [cached, dirtyFlag] = await Promise.all([
          AsyncStorage.getItem(cacheKey(currentUid)),
          AsyncStorage.getItem(dirtyKey(currentUid))
        ])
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

          const hasContent = ['holdings', 'savings', 'expenses', 'income'].some((k) => withProfile[k].length > 0)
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

  /** "Sync Now" / pull-to-refresh: two-way merge with the cloud. Resolves true on success. */
  async function handleRefresh() {
    if (!user?.uid) return false
    setRefreshing(true)
    try {
      return await pushNow({ manual: true })
    } finally {
      setRefreshing(false)
    }
  }

  async function handleLogout() {
    const uid = uidRef.current
    if (uid && dirtyRef.current) {
      const ok = await pushNow({ manual: true })
      if (!ok) {
        const proceed = await new Promise((resolve) =>
          Alert.alert(
            'Unsynced changes',
            'Some changes have not reached the cloud yet (you may be offline). Signing out will remove them from this phone.',
            [
              { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Sign out anyway', style: 'destructive', onPress: () => resolve(true) }
            ]
          )
        )
        if (!proceed) return
      }
    }
    clearTimeout(pushTimerRef.current)
    uidRef.current = null
    ownerRef.current = null
    if (uid) {
      await AsyncStorage.multiRemove([cacheKey(uid), dirtyKey(uid)]).catch(() => {})
    }
    try {
      await logoutMobile()
    } catch (err) {
      console.warn('Logout error', err)
    }
    setUser(null)
    setCurrentTab('Dashboard')
  }

  // Generic upsert used by all record types; applyLocalChange keeps unknown fields on edit
  function upsert(collection, record, activityFor) {
    updatePortfolio((curr) => {
      const list = curr[collection] || []
      const exists = list.some((r) => r.id === record.id)
      const nextList = exists ? list.map((r) => (r.id === record.id ? record : r)) : [record, ...list]
      const act = activityFor(exists)
      return {
        ...curr,
        [collection]: nextList,
        activities: act ? [act, ...(curr.activities || [])] : curr.activities
      }
    })
  }

  function remove(collection, id) {
    updatePortfolio((curr) => ({
      ...curr,
      [collection]: (curr[collection] || []).filter((r) => r.id !== id)
    }))
  }

  function handleSaveHolding(holding) {
    upsert('holdings', holding, (exists) =>
      activity(exists ? 'UPDATE' : 'BUY', `${exists ? 'Edited' : 'Bought'} ${holding.name}`, `${holding.qty} units @ ₹${holding.buy}`, (holding.qty || 0) * (holding.buy || 0), exists ? 'Updated' : 'Added', true))
  }

  function handleSaveSaving(saving) {
    upsert('savings', saving, (exists) =>
      activity('SAVINGS', `${exists ? 'Edited' : 'Added'} ${saving.name}`, `${saving.type}${saving.interest ? ` (${saving.interest}% p.a.)` : ''}`, saving.amount, exists ? 'Updated' : 'Added', true))
  }

  function handleSaveExpense(expense) {
    upsert('expenses', expense, (exists) =>
      activity('EXPENSE', `${exists ? 'Edited' : 'Spent on'} ${expense.category || 'Expense'}`, expense.description || expense.paymentMethod || 'Expense', expense.amount, exists ? 'Updated' : 'Logged', false))
  }

  function handleSaveIncome(inc) {
    upsert('income', inc, (exists) =>
      activity('INCOME', `${exists ? 'Edited' : 'Received'} ${inc.category || 'Income'}`, inc.description || inc.category || 'Income', inc.amount, exists ? 'Updated' : 'Received', true))
  }

  function handleUpdateProfile(profileData) {
    updatePortfolio((curr) => ({
      ...curr,
      profile: { ...(curr.profile || {}), ...profileData }
    }))
    if (profileData.name && profileData.name !== user?.displayName) {
      updateAccountDisplayName(profileData.name)
    }
  }

  const handleDeleteHolding = (id) => remove('holdings', id)
  const handleDeleteSaving = (id) => remove('savings', id)
  const handleDeleteExpense = (id) => remove('expenses', id)
  const handleDeleteIncome = (id) => remove('income', id)

  if (authLoading) {
    return (
      <View style={styles.splashContainer}>
        <StatusBar barStyle="light-content" backgroundColor="#0d0f14" />
        <View style={styles.splashBadge}>
          <Text style={styles.splashBadgeText}>P·</Text>
        </View>
        <Text style={styles.splashTitle}>Portfolio CRM</Text>
        <ActivityIndicator color="#f97316" style={{ marginTop: 16 }} />
      </View>
    )
  }

  if (!user) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <StatusBar barStyle="light-content" backgroundColor="#0d0f14" />
        <AuthScreen onAuthSuccess={(authUser) => setUser(authUser)} />
      </SafeAreaView>
    )
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" backgroundColor="#0d0f14" />

      {/* Main Tab Screen Content */}
      <View style={styles.mainContent}>
        {currentTab === 'Dashboard' && (
          <DashboardScreen
            portfolio={portfolio}
            user={user}
            refreshing={refreshing}
            onRefresh={handleRefresh}
            onNavigateTab={(tab) => setCurrentTab(tab)}
          />
        )}
        {currentTab === 'Holdings' && (
          <HoldingsScreen
            portfolio={portfolio}
            onSaveHolding={handleSaveHolding}
            onDeleteHolding={handleDeleteHolding}
          />
        )}
        {currentTab === 'Savings' && (
          <SavingsScreen
            portfolio={portfolio}
            onSaveSaving={handleSaveSaving}
            onDeleteSaving={handleDeleteSaving}
          />
        )}
        {currentTab === 'Allocation' && (
          <AllocationScreen portfolio={portfolio} />
        )}
        {currentTab === 'Expenses' && (
          <ExpensesScreen
            portfolio={portfolio}
            onSaveExpense={handleSaveExpense}
            onDeleteExpense={handleDeleteExpense}
            onSaveIncome={handleSaveIncome}
            onDeleteIncome={handleDeleteIncome}
          />
        )}
        {(currentTab === 'Profile' || currentTab === 'Settings') && (
          <SettingsScreen
            user={user}
            portfolio={portfolio}
            onUpdateProfile={handleUpdateProfile}
            onForceSync={handleRefresh}
            onLogout={handleLogout}
            syncState={syncState}
          />
        )}
      </View>

      {/* Bottom Navigation Bar */}
      <View style={styles.bottomBar}>
        {[
          { id: 'Dashboard', label: 'Overview', icon: LayoutDashboard },
          { id: 'Holdings', label: 'Holdings', icon: TrendingUp },
          { id: 'Savings', label: 'Savings', icon: Landmark },
          { id: 'Allocation', label: 'Allocation', icon: PieChart },
          { id: 'Expenses', label: 'Expenses', icon: Receipt },
          { id: 'Profile', label: 'Profile', icon: UserIcon }
        ].map((tab) => {
          const Icon = tab.icon
          const isActive = currentTab === tab.id || (tab.id === 'Profile' && currentTab === 'Settings')
          return (
            <TouchableOpacity
              key={tab.id}
              style={styles.tabItem}
              onPress={() => setCurrentTab(tab.id)}
              activeOpacity={0.7}
            >
              <Icon
                size={19}
                color={isActive ? '#f97316' : '#64748b'}
                strokeWidth={isActive ? 2.5 : 1.8}
                style={{ marginBottom: 3 }}
              />
              <Text style={[styles.tabLabel, isActive && styles.tabLabelActive]}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>
    </SafeAreaView>
  )
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#0d0f14'
  },
  splashContainer: {
    flex: 1,
    backgroundColor: '#0d0f14',
    justifyContent: 'center',
    alignItems: 'center'
  },
  splashBadge: {
    width: 64,
    height: 64,
    borderRadius: 22,
    backgroundColor: '#f97316',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16
  },
  splashBadgeText: {
    fontSize: 32,
    fontWeight: '800',
    color: '#ffffff'
  },
  splashTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff'
  },
  mainContent: {
    flex: 1
  },
  bottomBar: {
    flexDirection: 'row',
    height: 62,
    backgroundColor: '#181b22',
    borderTopWidth: 1,
    borderTopColor: '#262b35',
    justifyContent: 'space-around',
    alignItems: 'center'
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6
  },
  tabIcon: {
    fontSize: 18,
    marginBottom: 2,
    opacity: 0.5
  },
  tabIconActive: {
    opacity: 1
  },
  tabLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#94a3b8'
  },
  tabLabelActive: {
    color: '#f97316',
    fontWeight: '700'
  }
})
