import React from 'react'
import { View, Pressable } from 'react-native'
import { Pencil, Download, Upload, Trash2, KeyRound, LogOut, RefreshCw } from 'lucide-react-native'
import { useTheme, tint } from '../ui/theme'
import { Txt, Card, Avatar, Button, Segmented, Section, Progress, useUI } from '../ui/kit'
import { backupJSON, backupFileName, parseImportedJSON } from '../utils/data'
import { pickFile, shareTextFile } from '../utils/files'
import { estimateSizeBytes, FIRESTORE_SOFT_LIMIT_BYTES } from '../utils/portfolioSync'

const SYNC_TEXT = {
  synced: 'Everything is saved to the cloud.',
  syncing: 'Saving your latest changes.',
  offline: 'Offline. Changes are kept on this phone and sync when you reconnect.',
  error: 'The last sync failed. Your changes are safe on this phone and will retry.'
}

export default function ProfileScreen({ data, user, themePref, setThemePref, syncState, lastSyncedAt, openSheet, actions }) {
  const { confirm, toast } = useUI()
  const name = data.profile?.name || user.displayName || 'Your name'
  const size = estimateSizeBytes(data)
  const usedRatio = size / FIRESTORE_SOFT_LIMIT_BYTES
  const counts = { transactions: data.expenses.length + data.income.length, holdings: data.holdings.length, savings: data.savings.length }
  const memberSince = user.metadata?.creationTime ? new Date(user.metadata.creationTime).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : null

  async function onExport() {
    try {
      await shareTextFile(backupFileName(), backupJSON(data))
      toast('Backup ready')
    } catch (err) {
      toast(err?.message || 'Could not create the backup file.', 'error')
    }
  }

  async function onRestore() {
    let imported
    try {
      const file = await pickFile(['application/json', 'text/plain', '*/*'])
      if (!file) return
      imported = parseImportedJSON(await file.text())
    } catch (err) {
      toast(err?.message || 'This backup could not be read.', 'error')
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
    const ok = await confirm({ title: 'Sign out?', message: 'Your data stays in your account. This phone keeps no copy after you sign out.', confirmLabel: 'Sign out' })
    if (ok) actions.logout()
  }

  return (
    <View>
      <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18 }}>
        <Avatar uri={data.profile?.avatar} name={name} size={60} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Txt v="h2" numberOfLines={1}>{name}</Txt>
          <Txt v="small" color="muted" numberOfLines={1}>{user.email}</Txt>
          {memberSince ? <Txt v="small" color="faint">Since {memberSince}</Txt> : null}
        </View>
        <Button small variant="secondary" icon={Pencil} label="Edit" accessibilityLabel="Edit profile" onPress={() => openSheet({ type: 'profile' })} />
      </Card>

      <Section title="Appearance">
        <Segmented
          label="Theme"
          value={themePref}
          onChange={setThemePref}
          options={[
            { value: 'light', label: 'Light' },
            { value: 'dark', label: 'Dark' },
            { value: 'system', label: 'Same as phone' }
          ]}
        />
      </Section>

      <Section title="Sync">
        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Txt v="strong" color={syncState === 'error' ? 'brick' : syncState === 'offline' ? 'amber' : 'ink'} style={{ fontWeight: '800' }}>
                {SYNC_TEXT[syncState] || SYNC_TEXT.synced}
              </Txt>
              <Txt v="small" color="muted">
                Web, desktop and this phone share the same data.
                {lastSyncedAt ? ` Last synced ${new Date(lastSyncedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}.` : ''}
              </Txt>
            </View>
            <Button small variant="secondary" icon={RefreshCw} label="Sync now" onPress={actions.syncNow} />
          </View>
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Txt v="small" color="muted" style={{ fontWeight: '600' }}>Cloud space used</Txt>
              <Txt v="small" num style={{ fontWeight: '800' }}>{Math.max(1, Math.round(usedRatio * 100))}%</Txt>
            </View>
            <Progress value={usedRatio} max={1} tone={usedRatio > 0.9 ? 'over' : usedRatio > 0.7 ? 'warn' : null} label="Cloud space used" />
            <Txt v="small" color="muted">
              {counts.transactions} transactions, {counts.holdings} investments, {counts.savings} savings.
              {usedRatio > 0.7 ? ' Export a backup and delete old transactions to free space.' : ''}
            </Txt>
          </View>
        </Card>
      </Section>

      <Section title="Your data">
        <Card padded={false}>
          <Row icon={Download} title="Export backup" body="Save everything as a JSON file." onPress={onExport} first />
          <Row icon={Upload} title="Restore from backup" body="Replace your data with a backup file." onPress={onRestore} />
          <Row icon={Trash2} title="Delete all records" body="Start fresh on every device." onPress={onDeleteAll} danger />
        </Card>
      </Section>

      <Section title="Account">
        <Card padded={false}>
          <Row icon={KeyRound} title="Change password" body={`Send a reset link to ${user.email}.`} onPress={actions.sendResetEmail} first />
          <Row icon={LogOut} title="Sign out" body="Your data stays safe in your account." onPress={onSignOut} />
        </Card>
      </Section>

      <Txt v="small" color="faint" style={{ textAlign: 'center', marginTop: 24 }}>
        Portfolio CRM. Your data is private to your account.
      </Txt>
    </View>
  )
}

function Row({ icon: Icon, title, body, onPress, danger, first }) {
  const { c } = useTheme()
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: pressed ? c.sunken : 'transparent', borderTopWidth: first ? 0 : 1, borderTopColor: c.line })}
    >
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: danger ? tint(c.brick, 0.1) : c.sunken }}>
        <Icon size={18} color={danger ? c.brick : c.ink} />
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="strong" color={danger ? 'brick' : 'ink'} style={{ fontWeight: '800' }}>{title}</Txt>
        <Txt v="small" color="muted">{body}</Txt>
      </View>
    </Pressable>
  )
}
