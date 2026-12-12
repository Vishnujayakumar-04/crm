import { useEffect, useMemo, useState } from 'react'
import { Trash2, Upload } from 'lucide-react'
import { Sheet, Segmented, MoneyInput, Field, TextInput, Chip, Button, useUI, cx } from '../ui/primitives'
import { categoriesFor, categoryMeta } from '../ui/categories'
import { parseMoneyInput, money, groupDigits } from '../ui/format'
import { PAYMENT_METHODS, newId, todayLocal, toLocalDateString, isValidDateString } from '../utils/portfolioSync'

function yesterday() {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return toLocalDateString(d)
}

/**
 * Add or edit one expense / income.
 * spec: { kind: 'expense'|'income', record?, date? }
 */
export default function TransactionSheet({ open, spec, data, onClose, onSave, onDelete, onImport }) {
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

  // Reset the form every time the sheet opens
  useEffect(() => {
    if (!open || !spec) return
    const r = spec.record
    const k = spec.kind || 'expense'
    setKind(k)
    setAmount(r ? groupDigits(String(r.amount)) : '')
    setCategory(r ? r.category : '')
    setCategoryTouched(Boolean(r))
    setDescription(r?.description || '')
    setDate(r?.date || spec.date || todayLocal())
    setPaymentMethod(r?.paymentMethod || lastPaymentMethod(data.expenses) || 'UPI')
    setNotes(r?.notes || '')
    setShowNotes(Boolean(r?.notes))
    setErrors({})
  }, [open, spec])

  // Past descriptions -> category, so typing "Swiggy" picks Food again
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

  async function submit(e) {
    e?.preventDefault()
    const value = parseMoneyInput(amount)
    const next = {}
    if (!(value > 0)) next.amount = 'Enter an amount greater than zero.'
    if (!category) next.category = 'Pick a category.'
    if (!isValidDateString(date)) next.date = 'Pick a valid date.'
    setErrors(next)
    if (Object.keys(next).length) return

    const base = spec.record || {}
    const record = {
      ...base,
      id: base.id || newId(),
      amount: value,
      category,
      description: description.trim(),
      date,
      notes: notes.trim()
    }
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
  const isToday = date === todayLocal()
  const isYesterday = date === yesterday()

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={editing ? 'Edit transaction' : kind === 'income' ? 'Add income' : 'Add expense'}
      footer={
        <div className="flex gap-2">
          {editing ? (
            <Button variant="danger-quiet" icon={Trash2} onClick={remove}>
              Delete
            </Button>
          ) : (
            <Button variant="ghost" icon={Upload} onClick={() => { onClose(); onImport?.() }} className="text-muted">
              <span className="hidden sm:inline">Import statement</span>
              <span className="sm:hidden">Import</span>
            </Button>
          )}
          <Button type="submit" form="txn-form" block>
            {editing ? 'Save changes' : kind === 'income' ? 'Add income' : 'Add expense'}
          </Button>
        </div>
      }
    >
      <form id="txn-form" onSubmit={submit} className="space-y-6 pt-1" noValidate>
        <Segmented
          label="Type"
          value={kind}
          onChange={switchKind}
          options={[
            { value: 'expense', label: 'Expense' },
            { value: 'income', label: 'Income' }
          ]}
        />

        <div>
          <MoneyInput
            big
            value={amount}
            onChange={(e) => setAmount(groupDigits(e.target.value))}
            aria-label="Amount"
            invalid={Boolean(errors.amount)}
            data-autofocus
          />
          {errors.amount && (
            <p role="alert" className="mt-2 text-center text-[13px] font-semibold text-brick">
              {errors.amount}
            </p>
          )}
        </div>

        <Field label="Category" error={errors.category}>
          <div className="grid grid-cols-4 gap-1 sm:grid-cols-5 sm:gap-1.5" role="radiogroup" aria-label="Category">
            {cats.map((c) => {
              const meta = categoryMeta(c, kind)
              const Icon = meta.icon
              const active = c === category
              return (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setCategory(c)
                    setCategoryTouched(true)
                  }}
                  className={cx(
                    'flex flex-col items-center gap-1 rounded-xl border px-0.5 py-2 text-[10.5px] font-bold leading-tight tracking-[-0.01em] transition-colors sm:text-[11.5px]',
                    active ? 'border-ink bg-ink text-paper' : 'border-transparent bg-sunken/70 text-ink hover:bg-sunken'
                  )}
                >
                  <Icon size={19} strokeWidth={2.1} style={active ? undefined : { color: meta.color }} aria-hidden="true" />
                  <span className="w-full truncate text-center">{c}</span>
                </button>
              )
            })}
          </div>
        </Field>

        <Field label={kind === 'income' ? 'From' : 'What was it for?'} htmlFor="txn-desc" optional>
          <TextInput
            id="txn-desc"
            list="txn-desc-list"
            value={description}
            onChange={(e) => onDescriptionChange(e.target.value)}
            placeholder={kind === 'income' ? 'e.g. Acme salary' : 'e.g. Swiggy dinner'}
            maxLength={80}
            autoComplete="off"
          />
          <datalist id="txn-desc-list">
            {[...history.values()].map((h) => (
              <option key={h.text} value={h.text} />
            ))}
          </datalist>
        </Field>

        <Field label="Date" htmlFor="txn-date" error={errors.date}>
          <div className="flex flex-wrap items-center gap-2">
            <Chip selected={isToday} onClick={() => setDate(todayLocal())}>
              Today
            </Chip>
            <Chip selected={isYesterday} onClick={() => setDate(yesterday())}>
              Yesterday
            </Chip>
            <input
              id="txn-date"
              type="date"
              value={date}
              max="2100-12-31"
              onChange={(e) => setDate(e.target.value)}
              className={cx('field-input !h-9 !w-auto !rounded-full !py-0 text-sm font-semibold', !isToday && !isYesterday && 'border-ink')}
            />
          </div>
        </Field>

        {kind === 'expense' && (
          <Field label="Paid with">
            <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 md:mx-0 md:flex-wrap md:px-0">
              {PAYMENT_METHODS.map((m) => (
                <Chip key={m} selected={paymentMethod === m} onClick={() => setPaymentMethod(m)}>
                  {m}
                </Chip>
              ))}
            </div>
          </Field>
        )}

        {showNotes ? (
          <Field label="Note" htmlFor="txn-notes" optional>
            <textarea id="txn-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300} className="field-input resize-none" />
          </Field>
        ) : (
          <button type="button" onClick={() => setShowNotes(true)} className="text-sm font-bold text-muted hover:text-ink">
            + Add a note
          </button>
        )}
        {spec?.record?.source === 'import' && <p className="text-[13px] text-muted">Imported from a bank statement{spec.record.account ? ` (${spec.record.account})` : ''}.</p>}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  )
}

function lastPaymentMethod(expenses = []) {
  const manual = expenses.find((e) => e.source !== 'import' && e.paymentMethod)
  return manual?.paymentMethod
}
