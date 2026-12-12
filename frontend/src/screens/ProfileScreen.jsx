import { useRef } from 'react'
import { Pencil, Download, Upload, Trash2, KeyRound, LogOut, RefreshCw } from 'lucide-react'
import { Avatar, Button, Segmented, Section, Progress, useUI, cx } from '../ui/primitives'
import { exportDataAsJSON, parseImportedJSON } from '../utils/storage'
import { estimateSizeBytes, FIRESTORE_SOFT_LIMIT_BYTES } from '../utils/portfolioSync'

const SYNC_TEXT = {
  synced: 'Everything is saved to the cloud.',
  syncing: 'Saving your latest changes.',
  offline: 'Offline. Changes are kept on this device and sync when you reconnect.',
  error: 'The last sync failed. Your changes are safe on this device and will retry.'
}

export default function ProfileScreen({ data, user, themePref, setThemePref, syncState, lastSyncedAt, openSheet, actions }) {
  const { confirm, toast } = useUI()
  const fileRef = useRef(null)
  const name = data.profile?.name || user.displayName || 'Your name'
  const size = estimateSizeBytes(data)
  const usedRatio = size / FIRESTORE_SOFT_LIMIT_BYTES
  const counts = {
    transactions: data.expenses.length + data.income.length,
    holdings: data.holdings.length,
    savings: data.savings.length
  }
  const memberSince = user.metadata?.creationTime ? new Date(user.metadata.creationTime).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : null

  async function onRestore(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    let imported
    try {
      imported = parseImportedJSON(await file.text())
    } catch (err) {
      toast(err.message || 'This backup could not be read.', 'error')
      return
    }
    const n = imported.expenses.length + imported.income.length
    const ok = await confirm({
      title: 'Restore this backup?',
      message: `It has ${n} transactions, ${imported.holdings.length} investments and ${imported.savings.length} savings. Everything currently in your account is replaced on every device.`,
      confirmLabel: 'Replace my data',
      danger: true
    })
    if (ok) actions.replaceAllData(imported)
  }

  async function onDeleteAll() {
    const ok = await confirm({
      title: 'Delete all your records?',
      message: 'Every transaction, budget, investment and saving is deleted from this account on all devices. Your profile and sign-in stay. Export a backup first if you might need them.',
      confirmLabel: 'Delete everything',
      danger: true,
      typeToConfirm: 'DELETE'
    })
    if (ok) actions.resetAll()
  }

  async function onSignOut() {
    const ok = await confirm({ title: 'Sign out?', message: 'Your data stays in your account. This device keeps no copy after you sign out.', confirmLabel: 'Sign out' })
    if (ok) actions.logout()
  }

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div className="surface flex items-center gap-4 p-5">
        <Avatar src={data.profile?.avatar} name={name} size={64} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-extrabold">{name}</p>
          <p className="truncate text-sm text-muted">{user.email}</p>
          {memberSince && <p className="text-[13px] text-faint">Since {memberSince}</p>}
        </div>
        <Button size="sm" variant="secondary" icon={Pencil} onClick={() => openSheet({ type: 'profile' })}>
          Edit
        </Button>
      </div>

      <Section title="Appearance" id="pf-theme">
        <Segmented
          label="Theme"
          value={themePref}
          onChange={setThemePref}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'system', label: 'Same as device' }
          ]}
        />
      </Section>

      <Section title="Sync" id="pf-sync">
        <div className="surface space-y-4 p-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className={cx('font-bold', syncState === 'error' && 'text-brick', syncState === 'offline' && 'text-amber')}>{SYNC_TEXT[syncState]}</p>
              <p className="text-[13px] text-muted">
                Web, desktop and the phone app share the same data.
                {lastSyncedAt ? ` Last synced ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.` : ''}
              </p>
            </div>
            <Button size="sm" variant="secondary" icon={RefreshCw} onClick={actions.syncNow}>
              Sync now
            </Button>
          </div>
          <div className="space-y-1.5">
            <div className="flex justify-between text-[13px]">
              <span className="font-semibold text-muted">Cloud space used</span>
              <span className="num font-bold">{Math.max(1, Math.round(usedRatio * 100))}%</span>
            </div>
            <Progress value={usedRatio} max={1} tone={usedRatio > 0.9 ? 'over' : usedRatio > 0.7 ? 'warn' : null} label="Cloud space used" />
            <p className="text-[13px] text-muted">
              {counts.transactions} transactions, {counts.holdings} investments, {counts.savings} savings.
              {usedRatio > 0.7 ? ' Export a backup and delete old transactions to free space.' : ''}
            </p>
          </div>
        </div>
      </Section>

      <Section title="Your data" id="pf-data">
        <ul className="surface divide-y divide-line">
          <Row icon={Download} title="Export backup" body="Download everything as a JSON file." onClick={() => { exportDataAsJSON(data); toast('Backup downloaded') }} />
          <Row icon={Upload} title="Restore from backup" body="Replace your data with a backup file." onClick={() => fileRef.current?.click()} />
          <Row icon={Trash2} title="Delete all records" body="Start fresh on every device." onClick={onDeleteAll} danger />
        </ul>
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={onRestore} />
      </Section>

      <Section title="Account" id="pf-account">
        <ul className="surface divide-y divide-line">
          <Row icon={KeyRound} title="Change password" body={`Send a reset link to ${user.email}.`} onClick={actions.sendResetEmail} />
          <Row icon={LogOut} title="Sign out" body="Your data stays safe in your account." onClick={onSignOut} />
        </ul>
      </Section>

      <p className="pb-2 text-center text-[13px] text-faint">Portfolio CRM. Your data is private to your account.</p>
    </div>
  )
}

function Row({ icon: Icon, title, body, onClick, danger }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-sunken/60">
        <span className={cx('inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full', danger ? 'bg-brick/10 text-brick' : 'bg-sunken text-ink')}>
          <Icon size={18} aria-hidden="true" />
        </span>
        <span className="min-w-0">
          <span className={cx('block font-bold', danger && 'text-brick')}>{title}</span>
          <span className="block text-[13px] text-muted">{body}</span>
        </span>
      </button>
    </li>
  )
}
