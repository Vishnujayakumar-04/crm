import React, { useEffect, useState } from 'react'
import { View, ScrollView } from 'react-native'
import { Trash2 } from 'lucide-react-native'
import { useTheme, radius } from '../ui/theme'
import { Sheet, Field, Input, MoneyInput, Button, Chip, Txt, useUI } from '../ui/kit'
import DatePicker from '../ui/DatePicker'
import { money, parseMoneyInput } from '../ui/format'
import { SAVING_TYPES, newId, isValidDateString, estimateMaturity, todayLocal } from '../utils/portfolioSync'

const HAS_TERM = new Set(['Fixed Deposit', 'Recurring Deposit', 'PPF'])

export default function SavingsSheet({ open, record, onClose, onSave, onDelete }) {
  const { c } = useTheme()
  const { confirm } = useUI()
  const editing = Boolean(record)
  const [form, setForm] = useState({})
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!open) return
    setForm({
      name: record?.name || '',
      type: record?.type || 'Fixed Deposit',
      amount: record ? String(record.amount) : '',
      interest: record?.interest !== null && record?.interest !== undefined ? String(record.interest) : '',
      startDate: record?.startDate || (record ? '' : todayLocal()),
      maturity: record?.maturity || ''
    })
    setErrors({})
  }, [open, record])

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))
  const amount = parseMoneyInput(form.amount)
  const interest = form.interest === '' || form.interest === undefined ? null : parseMoneyInput(form.interest)
  const hasTerm = HAS_TERM.has(form.type)
  const estimate = hasTerm ? estimateMaturity(form.type, amount, interest, form.startDate, form.maturity) : null

  function submit() {
    const next = {}
    if (!String(form.name || '').trim()) next.name = 'Enter a name, e.g. SBI FD 1 year.'
    if (!(amount >= 0) || form.amount === '') next.amount = 'Enter the current balance.'
    if (interest !== null && !(interest >= 0 && interest < 50)) next.interest = 'Enter a rate between 0 and 50.'
    if (form.startDate && !isValidDateString(form.startDate)) next.startDate = 'Pick a valid date.'
    if (hasTerm && form.maturity && !isValidDateString(form.maturity)) next.maturity = 'Pick a valid date.'
    if (hasTerm && form.maturity && form.startDate && form.maturity <= form.startDate) next.maturity = 'Maturity must be after the start date.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave(
      {
        ...(record || {}),
        id: record?.id || newId(),
        name: form.name.trim(),
        type: form.type,
        amount,
        interest,
        startDate: form.startDate || null,
        maturity: hasTerm ? form.maturity || null : null,
        tenure: null
      },
      editing
    )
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
      title={editing ? 'Edit savings' : 'Add savings'}
      footer={
        <>
          {editing ? <Button variant="danger-quiet" icon={Trash2} label="Remove" onPress={remove} /> : null}
          <Button block label={editing ? 'Save changes' : 'Add savings'} onPress={submit} />
        </>
      }
    >
      <Field label="Name" error={errors.name}>
        <Input label="Name" value={form.name || ''} onChangeText={set('name')} placeholder="e.g. SBI FD 1 year" maxLength={60} invalid={Boolean(errors.name)} autoFocus={!editing} />
      </Field>
      <Field label="Type">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label="Type" contentContainerStyle={{ gap: 8 }}>
          {SAVING_TYPES.map((t) => (
            <Chip key={t} label={t} selected={form.type === t} onPress={() => set('type')(t)} />
          ))}
        </ScrollView>
      </Field>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Field label={form.type === 'Savings Account' ? 'Balance' : 'Amount'} error={errors.amount} style={{ flex: 1.3 }}>
          <MoneyInput label={form.type === 'Savings Account' ? 'Balance' : 'Amount'} value={form.amount || ''} onChangeText={set('amount')} placeholder="1,00,000" invalid={Boolean(errors.amount)} />
        </Field>
        <Field label="Interest % a year" optional error={errors.interest} style={{ flex: 1 }}>
          <Input label="Interest % a year" keyboardType="decimal-pad" value={form.interest || ''} onChangeText={(t) => set('interest')(t.replace(/[^\d.]/g, ''))} placeholder="7.1" invalid={Boolean(errors.interest)} />
        </Field>
      </View>
      <Field label="Start date" optional error={errors.startDate}>
        <DatePicker value={form.startDate || ''} onChange={set('startDate')} allowClear label="Start date" />
      </Field>
      {hasTerm && (
        <Field label="Maturity date" optional error={errors.maturity}>
          <DatePicker value={form.maturity || ''} onChange={set('maturity')} allowClear label="Maturity date" />
        </Field>
      )}
      {estimate ? (
        <View style={{ marginTop: 18, backgroundColor: c.sunken, borderRadius: radius.lg, paddingHorizontal: 16, paddingVertical: 12 }}>
          <Txt v="small" color="muted">Estimated at maturity</Txt>
          <Txt v="h3" num>{money(estimate, { whole: true })}</Txt>
          {amount > 0 ? <Txt v="small" color="leaf" num style={{ fontWeight: '700' }}>{money(estimate - amount, { whole: true, sign: true })} interest</Txt> : null}
        </View>
      ) : null}
    </Sheet>
  )
}
