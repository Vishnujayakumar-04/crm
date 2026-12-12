import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, Pressable, ScrollView } from 'react-native'
import { Trash2, Upload } from 'lucide-react-native'
import { useTheme, radius } from '../ui/theme'
import { Sheet, Segmented, MoneyInput, Field, Input, Chip, Button, Txt, LinkButton, useUI } from '../ui/kit'
import DatePicker from '../ui/DatePicker'
import { categoriesFor, categoryMeta } from '../ui/categories'
import { parseMoneyInput, money } from '../ui/format'
import { PAYMENT_METHODS, newId, todayLocal, isValidDateString } from '../utils/portfolioSync'

/** Add or edit one expense / income. spec: { kind: 'expense'|'income', record?, date? } */
export default function TransactionSheet({ open, spec, data, onClose, onSave, onDelete, onImport }) {
  const { c } = useTheme()
  const { confirm } = useUI()
  const editing = Boolean(spec?.record)
  const [kind, setKind] = useState('expense')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [categoryTouched, setCategoryTouched] = useState(false)
  const [description, setDescription] = useState('')
  const [date, setDate] = useState(todayLocal())
  const [paymentMethod, setPaymentMethod] = useState('UPI')
  const [notes, setNotes] = useState('')
  const [showNotes, setShowNotes] = useState(false)
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!open || !spec) return
    const r = spec.record
    setKind(spec.kind || 'expense')
    setAmount(r ? String(r.amount) : '')
    setCategory(r ? r.category : '')
    setCategoryTouched(Boolean(r))
    setDescription(r?.description || '')
    setDate(r?.date || spec.date || todayLocal())
    setPaymentMethod(r?.paymentMethod || lastPaymentMethod(data.expenses) || 'UPI')
    setNotes(r?.notes || '')
    setShowNotes(Boolean(r?.notes))
    setErrors({})
  }, [open, spec])

  // Past descriptions -> category, so picking "Swiggy" selects Food again
  const history = useMemo(() => {
    const list = kind === 'income' ? data.income : data.expenses
    const map = new Map()
    for (const r of list) {
      const key = String(r.description || '').trim()
      if (key && !map.has(key.toLowerCase())) map.set(key.toLowerCase(), { text: key, category: r.category })
      if (map.size >= 60) break
    }
    return map
  }, [kind, data.expenses, data.income])

  const q = description.trim().toLowerCase()
  const suggestions = q.length >= 1 ? [...history.values()].filter((h) => h.text.toLowerCase().includes(q) && h.text.toLowerCase() !== q).slice(0, 4) : []

  function onDescriptionChange(value) {
    setDescription(value)
    const hit = history.get(value.trim().toLowerCase())
    if (hit && !categoryTouched) setCategory(hit.category)
  }

  function switchKind(next) {
    setKind(next)
    if (!categoriesFor(next).includes(category)) {
      setCategory('')
      setCategoryTouched(false)
    }
  }

  function submit() {
    const value = parseMoneyInput(amount)
    const next = {}
    if (!(value > 0)) next.amount = 'Enter an amount greater than zero.'
    if (!category) next.category = 'Pick a category.'
    if (!isValidDateString(date)) next.date = 'Pick a valid date.'
    setErrors(next)
    if (Object.keys(next).length) return

    const base = spec.record || {}
    const record = { ...base, id: base.id || newId(), amount: value, category, description: description.trim(), date, notes: notes.trim() }
    delete record.kind
    if (kind === 'expense') record.paymentMethod = paymentMethod
    else delete record.paymentMethod
    onSave(kind, record, editing ? spec.kind : null)
    onClose()
  }

  async function remove() {
    const ok = await confirm({
      title: 'Delete this transaction?',
      message: `${spec.record.description || spec.record.category}, ${money(spec.record.amount)} on ${spec.record.date}.`,
      confirmLabel: 'Delete',
      danger: true
    })
    if (!ok) return
    onDelete(spec.kind, spec.record.id)
    onClose()
  }

  const cats = categoriesFor(kind)

  return (
    <Sheet
      visible={open}
      onClose={onClose}
      title={editing ? 'Edit transaction' : kind === 'income' ? 'Add income' : 'Add expense'}
      footer={
        <>
          {editing ? (
            <Button variant="danger-quiet" icon={Trash2} label="Delete" onPress={remove} />
          ) : (
            <Button
              variant="ghost"
              icon={Upload}
              label="Import"
              accessibilityLabel="Import statement"
              onPress={() => {
                onClose()
                onImport?.()
              }}
            />
          )}
          <Button block label={editing ? 'Save changes' : kind === 'income' ? 'Add income' : 'Add expense'} onPress={submit} />
        </>
      }
    >
      <Segmented
        label="Type"
        value={kind}
        onChange={switchKind}
        options={[
          { value: 'expense', label: 'Expense' },
          { value: 'income', label: 'Income' }
        ]}
        style={{ marginTop: 14 }}
      />

      <View style={{ marginTop: 18 }}>
        <MoneyInput big value={amount} onChangeText={setAmount} invalid={Boolean(errors.amount)} label="Amount" autoFocus={!editing} />
        {errors.amount ? (
          <Txt v="small" color="brick" role="alert" style={{ textAlign: 'center', marginTop: 8, fontWeight: '700' }}>
            {errors.amount}
          </Txt>
        ) : null}
      </View>

      <Field label="Category" error={errors.category}>
        <View role="radiogroup" aria-label="Category" style={{ flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -3 }}>
          {cats.map((name) => {
            const meta = categoryMeta(name, kind)
            const Icon = meta.icon
            const active = name === category
            return (
              <View key={name} style={{ width: '25%', padding: 3 }}>
                <Pressable
                  role="radio"
                  aria-checked={active}
                  aria-label={name}
                  onPress={() => {
                    setCategory(name)
                    setCategoryTouched(true)
                  }}
                  style={{ alignItems: 'center', gap: 4, paddingVertical: 10, paddingHorizontal: 2, borderRadius: 12, borderWidth: 1, borderColor: active ? c.ink : 'transparent', backgroundColor: active ? c.ink : c.sunken }}
                >
                  <Icon size={19} color={active ? c.paper : meta.color} strokeWidth={2.1} />
                  <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color: active ? c.paper : c.ink }}>
                    {name}
                  </Text>
                </Pressable>
              </View>
            )
          })}
        </View>
      </Field>

      <Field label={kind === 'income' ? 'From' : 'What was it for?'} optional>
        <Input
          label={kind === 'income' ? 'From' : 'What was it for?'}
          value={description}
          onChangeText={onDescriptionChange}
          placeholder={kind === 'income' ? 'e.g. Acme salary' : 'e.g. Swiggy dinner'}
          maxLength={80}
          autoCorrect={false}
        />
        {suggestions.length > 0 && (
          <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 8 }}>
            {suggestions.map((s) => (
              <Pressable
                key={s.text}
                role="button"
                aria-label={`Use ${s.text}`}
                onPress={() => {
                  setDescription(s.text)
                  if (!categoryTouched) setCategory(s.category)
                }}
                style={{ paddingHorizontal: 12, paddingVertical: 7, borderRadius: radius.pill, backgroundColor: c.sunken }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: c.ink }}>{s.text}</Text>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </Field>

      <Field label="Date" error={errors.date}>
        <DatePicker value={date} onChange={setDate} />
      </Field>

      {kind === 'expense' && (
        <Field label="Paid with">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label="Paid with" contentContainerStyle={{ gap: 8 }}>
            {PAYMENT_METHODS.map((m) => (
              <Chip key={m} label={m} selected={paymentMethod === m} onPress={() => setPaymentMethod(m)} />
            ))}
          </ScrollView>
        </Field>
      )}

      {showNotes ? (
        <Field label="Note" optional>
          <Input label="Note" value={notes} onChangeText={setNotes} multiline numberOfLines={2} maxLength={300} style={{ minHeight: 70, textAlignVertical: 'top' }} />
        </Field>
      ) : (
        <LinkButton label="+ Add a note" color="muted" onPress={() => setShowNotes(true)} style={{ marginTop: 18 }} />
      )}
      {spec?.record?.source === 'import' ? (
        <Txt v="small" color="muted" style={{ marginTop: 14 }}>
          Imported from a bank statement{spec.record.account ? ` (${spec.record.account})` : ''}.
        </Txt>
      ) : null}
    </Sheet>
  )
}

function lastPaymentMethod(expenses = []) {
  const manual = expenses.find((e) => e.source !== 'import' && e.paymentMethod)
  return manual?.paymentMethod
}
