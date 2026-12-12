import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Sheet, Field, TextInput, SelectInput, MoneyInput, Button, useUI } from '../ui/primitives'
import { money, parseMoneyInput } from '../ui/format'
import { SAVING_TYPES, newId, isValidDateString, estimateMaturity, todayLocal } from '../utils/portfolioSync'

const HAS_TERM = new Set(['Fixed Deposit', 'Recurring Deposit', 'PPF'])

export default function SavingsSheet({ open, record, onClose, onSave, onDelete }) {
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

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const amount = parseMoneyInput(form.amount)
  const interest = form.interest === '' ? null : parseMoneyInput(form.interest)
  const hasTerm = HAS_TERM.has(form.type)
  const estimate = hasTerm ? estimateMaturity(form.type, amount, interest, form.startDate, form.maturity) : null

  function submit(e) {
    e?.preventDefault()
    const next = {}
    if (!form.name.trim()) next.name = 'Enter a name, e.g. SBI FD 1 year.'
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
      open={open}
      onClose={onClose}
      title={editing ? 'Edit savings' : 'Add savings or deposit'}
      footer={
        <div className="flex gap-2">
          {editing && (
            <Button variant="danger-quiet" icon={Trash2} onClick={remove}>
              Remove
            </Button>
          )}
          <Button type="submit" form="saving-form" block>
            {editing ? 'Save changes' : 'Add'}
          </Button>
        </div>
      }
    >
      <form id="saving-form" onSubmit={submit} className="space-y-4 pt-1" noValidate>
        <Field label="Name" htmlFor="s-name" error={errors.name}>
          <TextInput id="s-name" value={form.name || ''} onChange={set('name')} placeholder="e.g. SBI FD 1 year" maxLength={60} invalid={Boolean(errors.name)} data-autofocus />
        </Field>
        <Field label="Type" htmlFor="s-type">
          <SelectInput id="s-type" value={form.type || 'Fixed Deposit'} onChange={set('type')}>
            {SAVING_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </SelectInput>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={form.type === 'Savings Account' ? 'Balance' : 'Amount'} htmlFor="s-amount" error={errors.amount}>
            <MoneyInput id="s-amount" value={form.amount || ''} onChange={set('amount')} placeholder="1,00,000" invalid={Boolean(errors.amount)} />
          </Field>
          <Field label="Interest % a year" htmlFor="s-rate" optional error={errors.interest}>
            <TextInput id="s-rate" inputMode="decimal" value={form.interest || ''} onChange={set('interest')} placeholder="7.1" className="num" invalid={Boolean(errors.interest)} />
          </Field>
        </div>
        {hasTerm && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start date" htmlFor="s-start" error={errors.startDate}>
              <TextInput id="s-start" type="date" value={form.startDate || ''} onChange={set('startDate')} />
            </Field>
            <Field label="Maturity date" htmlFor="s-mat" optional error={errors.maturity}>
              <TextInput id="s-mat" type="date" value={form.maturity || ''} onChange={set('maturity')} invalid={Boolean(errors.maturity)} />
            </Field>
          </div>
        )}
        {estimate && (
          <p className="rounded-2xl bg-sunken px-4 py-3 text-sm">
            Estimated at maturity <span className="num font-extrabold">{money(estimate, { whole: true })}</span>
            <span className="text-muted">{form.type === 'PPF' ? ', compounding yearly' : ', compounding quarterly'}</span>
          </p>
        )}
        {form.type === 'Recurring Deposit' && <p className="text-[13px] text-muted">Enter the balance so far; update it as you pay instalments.</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  )
}
