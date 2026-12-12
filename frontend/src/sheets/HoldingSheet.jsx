import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Sheet, Field, TextInput, SelectInput, MoneyInput, Button, useUI, cx } from '../ui/primitives'
import { money, percent, parseMoneyInput } from '../ui/format'
import { HOLDING_TYPES, newId, isValidDateString } from '../utils/portfolioSync'

export default function HoldingSheet({ open, record, onClose, onSave, onDelete }) {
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
      current: record && record.current !== record.buy ? String(record.current) : record ? String(record.current) : '',
      buyDate: record?.buyDate || ''
    })
    setErrors({})
  }, [open, record])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const qty = parseMoneyInput(form.qty)
  const buy = parseMoneyInput(form.buy)
  const current = parseMoneyInput(form.current)
  const invested = qty > 0 && buy > 0 ? qty * buy : 0
  const value = qty > 0 ? qty * (current > 0 ? current : buy > 0 ? buy : 0) : 0
  const gain = value - invested

  function submit(e) {
    e?.preventDefault()
    const next = {}
    if (!form.name.trim()) next.name = 'Enter the name or symbol.'
    if (!(qty > 0)) next.qty = 'Enter how many units you hold.'
    if (!(buy > 0)) next.buy = 'Enter your average buy price.'
    if (form.current && !(current > 0)) next.current = 'Enter a valid price or leave it empty.'
    if (form.buyDate && !isValidDateString(form.buyDate)) next.buyDate = 'Pick a valid date.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave(
      {
        ...(record || {}),
        id: record?.id || newId(),
        name: form.name.trim(),
        type: form.type,
        qty,
        buy,
        current: current > 0 ? current : buy,
        buyDate: form.buyDate || ''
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
      title={editing ? 'Edit investment' : 'Add investment'}
      footer={
        <div className="flex gap-2">
          {editing && (
            <Button variant="danger-quiet" icon={Trash2} onClick={remove}>
              Remove
            </Button>
          )}
          <Button type="submit" form="holding-form" block>
            {editing ? 'Save changes' : 'Add investment'}
          </Button>
        </div>
      }
    >
      <form id="holding-form" onSubmit={submit} className="space-y-4 pt-1" noValidate>
        <Field label="Name or symbol" htmlFor="h-name" error={errors.name}>
          <TextInput id="h-name" value={form.name || ''} onChange={set('name')} placeholder="e.g. TCS or Parag Parikh Flexi Cap" maxLength={60} invalid={Boolean(errors.name)} data-autofocus />
        </Field>
        <Field label="Type" htmlFor="h-type">
          <SelectInput id="h-type" value={form.type || 'Stock'} onChange={set('type')}>
            {HOLDING_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </SelectInput>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Units" htmlFor="h-qty" error={errors.qty}>
            <TextInput id="h-qty" inputMode="decimal" value={form.qty || ''} onChange={set('qty')} placeholder="10" invalid={Boolean(errors.qty)} className="num" />
          </Field>
          <Field label="Avg. buy price" htmlFor="h-buy" error={errors.buy}>
            <MoneyInput id="h-buy" value={form.buy || ''} onChange={set('buy')} placeholder="3,450" invalid={Boolean(errors.buy)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Current price" htmlFor="h-cur" error={errors.current} hint="Update it whenever you check.">
            <MoneyInput id="h-cur" value={form.current || ''} onChange={set('current')} placeholder="Same as buy" invalid={Boolean(errors.current)} />
          </Field>
          <Field label="Bought on" htmlFor="h-date" optional error={errors.buyDate}>
            <TextInput id="h-date" type="date" value={form.buyDate || ''} onChange={set('buyDate')} />
          </Field>
        </div>

        {invested > 0 && (
          <dl className="grid grid-cols-3 gap-2 rounded-2xl bg-sunken px-4 py-3 text-sm">
            <div>
              <dt className="text-muted">Invested</dt>
              <dd className="num font-extrabold">{money(invested, { whole: true })}</dd>
            </div>
            <div>
              <dt className="text-muted">Value</dt>
              <dd className="num font-extrabold">{money(value, { whole: true })}</dd>
            </div>
            <div>
              <dt className="text-muted">Gain</dt>
              <dd className={cx('num font-extrabold', gain > 0 ? 'text-leaf' : gain < 0 ? 'text-brick' : '')}>
                {money(gain, { whole: true, sign: true })}
                <span className="block text-xs font-bold">{percent(invested ? (gain / invested) * 100 : 0)}</span>
              </dd>
            </div>
          </dl>
        )}
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  )
}
