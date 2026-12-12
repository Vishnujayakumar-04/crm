import React, { useEffect, useState } from 'react'
import { View, ScrollView } from 'react-native'
import { Trash2 } from 'lucide-react-native'
import { useTheme, radius } from '../ui/theme'
import { Sheet, Field, Input, MoneyInput, Button, Chip, Txt, useUI } from '../ui/kit'
import DatePicker from '../ui/DatePicker'
import { money, percent, parseMoneyInput } from '../ui/format'
import { HOLDING_TYPES, newId, isValidDateString } from '../utils/portfolioSync'

export default function HoldingSheet({ open, record, onClose, onSave, onDelete }) {
  const { c } = useTheme()
  const { confirm } = useUI()
  const editing = Boolean(record)
  const [form, setForm] = useState({})
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!open) return
    setForm({
      name: record?.name || '',
      type: record?.type || 'Stock',
      qty: record ? String(record.qty) : '',
      buy: record ? String(record.buy) : '',
      current: record ? String(record.current) : '',
      buyDate: record?.buyDate || ''
    })
    setErrors({})
  }, [open, record])

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const qty = parseMoneyInput(form.qty)
  const buy = parseMoneyInput(form.buy)
  const current = parseMoneyInput(form.current)
  const invested = qty > 0 && buy > 0 ? qty * buy : 0
  const value = qty > 0 ? qty * (current > 0 ? current : buy > 0 ? buy : 0) : 0
  const gain = value - invested

  function submit() {
    const next = {}
    if (!String(form.name || '').trim()) next.name = 'Enter the name or symbol.'
    if (!(qty > 0)) next.qty = 'Enter how many units you hold.'
    if (!(buy > 0)) next.buy = 'Enter your average buy price.'
    if (form.current && !(current > 0)) next.current = 'Enter a valid price or leave it empty.'
    if (form.buyDate && !isValidDateString(form.buyDate)) next.buyDate = 'Pick a valid date.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave({ ...(record || {}), id: record?.id || newId(), name: form.name.trim(), type: form.type, qty, buy, current: current > 0 ? current : buy, buyDate: form.buyDate || '' }, editing)
    onClose()
  }

  async function remove() {
    const ok = await confirm({ title: `Remove ${record.name}?`, message: 'It will be removed from your net worth on every device.', confirmLabel: 'Remove', danger: true })
    if (!ok) return
    onDelete(record.id)
    onClose()
  }

  return (
    <Sheet
      visible={open}
      onClose={onClose}
      title={editing ? 'Edit investment' : 'Add investment'}
      footer={
        <>
          {editing ? <Button variant="danger-quiet" icon={Trash2} label="Remove" onPress={remove} /> : null}
          <Button block label={editing ? 'Save changes' : 'Add investment'} onPress={submit} />
        </>
      }
    >
      <Field label="Name or symbol" error={errors.name}>
        <Input label="Name or symbol" value={form.name || ''} onChangeText={set('name')} placeholder="e.g. TCS or Parag Parikh Flexi Cap" maxLength={60} invalid={Boolean(errors.name)} autoFocus={!editing} />
      </Field>
      <Field label="Type">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label="Type" contentContainerStyle={{ gap: 8 }}>
          {HOLDING_TYPES.map((t) => (
            <Chip key={t} label={t} selected={form.type === t} onPress={() => set('type')(t)} />
          ))}
        </ScrollView>
      </Field>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Field label="Units" error={errors.qty} style={{ flex: 1 }}>
          <Input label="Units" keyboardType="decimal-pad" value={form.qty || ''} onChangeText={(t) => set('qty')(t.replace(/[^\d.]/g, ''))} placeholder="10" invalid={Boolean(errors.qty)} />
        </Field>
        <Field label="Avg. buy price" error={errors.buy} style={{ flex: 1 }}>
          <MoneyInput label="Avg. buy price" value={form.buy || ''} onChangeText={set('buy')} placeholder="3,450" invalid={Boolean(errors.buy)} />
        </Field>
      </View>
      <Field label="Current price" error={errors.current} hint="Update it whenever you check.">
        <MoneyInput label="Current price" value={form.current || ''} onChangeText={set('current')} placeholder="Same as buy" invalid={Boolean(errors.current)} />
      </Field>
      <Field label="Bought on" optional error={errors.buyDate}>
        <DatePicker value={form.buyDate || ''} onChange={set('buyDate')} allowClear label="Bought on" />
      </Field>
      {invested > 0 && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 18, backgroundColor: c.sunken, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 12 }}>
          <Stat label="Invested" value={money(invested, { whole: true })} />
          <Stat label="Value" value={money(value, { whole: true })} />
          <Stat label="Gain" value={money(gain, { whole: true, sign: true })} sub={percent(invested ? (gain / invested) * 100 : 0)} color={gain > 0 ? 'leaf' : gain < 0 ? 'brick' : 'ink'} />
        </View>
      )}
    </Sheet>
  )
}

function Stat({ label, value, sub, color = 'ink' }) {
  return (
    <View style={{ flex: 1 }}>
      <Txt v="small" color="muted">{label}</Txt>
      <Txt v="strong" num color={color} style={{ fontWeight: '800' }}>{value}</Txt>
      {sub ? <Txt v="small" num color={color} style={{ fontWeight: '700' }}>{sub}</Txt> : null}
    </View>
  )
}
