import { useEffect, useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { Sheet, MoneyInput, Field, Chip, Button, CategoryIcon, useUI } from '../ui/primitives'
import { money, parseMoneyInput, groupDigits } from '../ui/format'
import { EXPENSE_CATEGORIES, computeMonthPlan, getMonthBudget, monthLabel, shiftMonth } from '../utils/portfolioSync'

const LIMIT_CATEGORIES = EXPENSE_CATEGORIES.filter((c) => c !== 'Transfers')

export default function BudgetSheet({ open, month, data, onClose, onSave, onRemove }) {
  const { confirm } = useUI()
  const [amount, setAmount] = useState('')
  const [limits, setLimits] = useState({})
  const [showAll, setShowAll] = useState(false)
  const [error, setError] = useState('')

  const plan = useMemo(() => computeMonthPlan(data, month), [data, month])
  const own = data.budgets.find((b) => b.month === month)
  const existing = getMonthBudget(data.budgets, month)
  const lastMonthPlan = useMemo(() => computeMonthPlan(data, shiftMonth(month, -1)), [data, month])
  const label = monthLabel(month, { month: 'long', year: 'numeric' })

  useEffect(() => {
    if (!open) return
    setAmount(existing?.amount ? groupDigits(String(existing.amount)) : '')
    const l = {}
    for (const [k, v] of Object.entries(existing?.categoryLimits || {})) l[k] = groupDigits(String(v))
    setLimits(l)
    setShowAll(false)
    setError('')
  }, [open, month])

  const spentBy = useMemo(() => Object.fromEntries(plan.categories.map((c) => [c.name, c.spent])), [plan])
  const lastSpentBy = useMemo(() => Object.fromEntries(lastMonthPlan.categories.map((c) => [c.name, c.spent])), [lastMonthPlan])
  // Categories you actually use come first
  const ordered = useMemo(() => {
    const score = (c) => (limits[c] ? 1e12 : 0) + (spentBy[c] || 0) + (lastSpentBy[c] || 0)
    return [...LIMIT_CATEGORIES].sort((a, b) => score(b) - score(a))
  }, [spentBy, lastSpentBy, open])
  const visible = showAll ? ordered : ordered.filter((c, i) => i < 5 || limits[c])

  const value = parseMoneyInput(amount)
  const limitsTotal = Object.values(limits).reduce((s, v) => s + (parseMoneyInput(v) || 0), 0)

  const suggestions = []
  if (plan.earned > 0) suggestions.push({ label: `This month's income ${money(plan.earned, { whole: true })}`, value: plan.earned })
  if (lastMonthPlan.spent > 0) suggestions.push({ label: `Last month's spending ${money(lastMonthPlan.spent, { whole: true })}`, value: Math.round(lastMonthPlan.spent) })

  function submit(e) {
    e?.preventDefault()
    if (!(value > 0)) {
      setError('Enter how much you have for the month.')
      return
    }
    const categoryLimits = {}
    for (const [k, v] of Object.entries(limits)) {
      const n = parseMoneyInput(v)
      if (n > 0) categoryLimits[k] = n
    }
    onSave(month, { amount: value, categoryLimits })
    onClose()
  }

  async function remove() {
    const ok = await confirm({
      title: `Remove the ${label} budget?`,
      message: 'Your transactions stay. The month will use your income instead, or an earlier month\'s budget if there is one.',
      confirmLabel: 'Remove budget',
      danger: true
    })
    if (!ok) return
    onRemove(month)
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={`${label} budget`}
      description="Applies to this month and carries over to later months until you change it."
      footer={
        <div className="flex gap-2">
          {own && (
            <Button variant="danger-quiet" icon={Trash2} onClick={remove}>
              Remove
            </Button>
          )}
          <Button type="submit" form="budget-form" block>
            Save budget
          </Button>
        </div>
      }
    >
      <form id="budget-form" onSubmit={submit} className="space-y-6 pt-2" noValidate>
        <div>
          <MoneyInput big value={amount} onChange={(e) => { setAmount(groupDigits(e.target.value)); setError('') }} aria-label="Budget amount" invalid={Boolean(error)} data-autofocus />
          {error && (
            <p role="alert" className="mt-2 text-center text-[13px] font-semibold text-brick">
              {error}
            </p>
          )}
          {suggestions.length > 0 && (
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <Chip key={s.label} selected={value === s.value} onClick={() => { setAmount(groupDigits(String(s.value))); setError('') }}>
                  {s.label}
                </Chip>
              ))}
            </div>
          )}
        </div>

        <Field label="Category limits" optional hint={limitsTotal > 0 ? `Limits add up to ${money(limitsTotal, { whole: true })}${value > 0 ? ` of ${money(value, { whole: true })}` : ''}.` : 'Get a warning before one category eats the whole budget.'}>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {visible.map((c) => (
              <li key={c} className="flex items-center gap-3 px-3 py-2.5">
                <CategoryIcon name={c} size={34} />
                <label htmlFor={`limit-${c}`} className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold">{c}</span>
                  <span className="num block text-[12px] text-muted">
                    {spentBy[c] ? `${money(spentBy[c], { whole: true })} spent` : lastSpentBy[c] ? `${money(lastSpentBy[c], { whole: true })} last month` : 'Nothing spent yet'}
                  </span>
                </label>
                <div className="w-28 shrink-0">
                  <MoneyInput
                    id={`limit-${c}`}
                    value={limits[c] || ''}
                    placeholder="No limit"
                    onChange={(e) => setLimits((l) => ({ ...l, [c]: groupDigits(e.target.value) }))}
                    className="!py-2 text-sm"
                  />
                </div>
              </li>
            ))}
          </ul>
          {!showAll && ordered.length > visible.length && (
            <button type="button" onClick={() => setShowAll(true)} className="mt-2 text-sm font-bold text-muted hover:text-ink">
              Show all {ordered.length} categories
            </button>
          )}
        </Field>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  )
}
