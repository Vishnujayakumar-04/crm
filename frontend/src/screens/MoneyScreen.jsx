import { useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Search, Upload, Download, ReceiptIndianRupee, Target, Pencil, X } from 'lucide-react'
import { Segmented, Section, EmptyState, Button, IconButton, SelectInput, Progress, CategoryIcon, LinkButton, cx, useUI } from '../ui/primitives'
import { mergeTransactions, groupByDay, DayGroups } from '../ui/TransactionList'
import MoneyStrip from '../ui/MoneyStrip'
import { categoryMeta } from '../ui/categories'
import { money } from '../ui/format'
import { computeMonthPlan, monthKey, monthLabel, shiftMonth } from '../utils/portfolioSync'

export default function MoneyScreen({ data, month, setMonth, openSheet }) {
  const { toast } = useUI()
  const [view, setView] = useState('transactions')
  const [kind, setKind] = useState('all')
  const [category, setCategory] = useState('')
  const [query, setQuery] = useState('')
  const current = monthKey()
  const plan = useMemo(() => computeMonthPlan(data, month), [data.expenses, data.income, data.budgets, month])
  const label = monthLabel(month)

  const all = useMemo(() => mergeTransactions(plan.expenses, plan.income), [plan])
  const categoriesHere = useMemo(() => [...new Set(all.map((t) => t.category))].sort(), [all])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return all.filter(
      (t) =>
        (kind === 'all' || t.kind === kind) &&
        (!category || t.category === category) &&
        (!q || `${t.description} ${t.category} ${t.notes || ''} ${t.paymentMethod || ''} ${t.amount}`.toLowerCase().includes(q))
    )
  }, [all, kind, category, query])
  const groups = useMemo(() => groupByDay(filtered), [filtered])
  const filtering = kind !== 'all' || category || query

  function exportCsv() {
    if (!all.length) return
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [['Date', 'Type', 'Category', 'Description', 'Amount', 'Payment method', 'Notes'].map(esc).join(',')]
    for (const t of [...all].reverse()) {
      lines.push([t.date, t.kind === 'income' ? 'Income' : 'Expense', t.category, t.description, t.amount, t.paymentMethod || '', t.notes || ''].map(esc).join(','))
    }
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `transactions-${month}.csv`
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
    toast(`Downloaded ${all.length} transactions for ${label}`)
  }

  return (
    <div className="space-y-6">
      {/* Month switcher */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          <IconButton icon={ChevronLeft} label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))} />
          <h1 className="min-w-[10.5ch] text-center text-xl font-extrabold tracking-tight md:text-title">{label}</h1>
          <IconButton icon={ChevronRight} label="Next month" onClick={() => setMonth(shiftMonth(month, 1))} />
        </div>
        {month !== current && (
          <Button size="sm" variant="quiet" onClick={() => setMonth(current)}>
            This month
          </Button>
        )}
      </div>

      <dl className="surface grid grid-cols-3 divide-x divide-line">
        <Total label="Spent" value={money(plan.spent, { whole: true })} />
        <Total label="Income" value={money(plan.earned, { whole: true })} tone={plan.earned > 0 ? 'text-leaf' : undefined} />
        <Total
          label={plan.hasBudget ? 'Left of budget' : 'Left of income'}
          value={plan.available > 0 ? money(plan.left, { whole: true }) : '—'}
          tone={plan.left < 0 ? 'text-brick' : undefined}
        />
      </dl>

      <Segmented
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: 'transactions', label: 'Transactions' },
          { value: 'budget', label: 'Budget' }
        ]}
        className="md:max-w-xs"
      />

      {view === 'transactions' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="relative flex-1">
              <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search description, category, amount"
                aria-label="Search transactions"
                className="field-input pl-10"
              />
            </div>
            <div className="flex gap-2">
              <Segmented
                label="Type"
                size="sm"
                value={kind}
                onChange={setKind}
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'expense', label: 'Spent' },
                  { value: 'income', label: 'Income' }
                ]}
                className="flex-1 md:w-60 md:flex-none"
              />
              <SelectInput value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="!h-10 !w-auto !py-0 text-sm">
                <option value="">All categories</option>
                {categoriesHere.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </SelectInput>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <p className="text-sm text-muted">
              {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
              {filtering && (
                <button
                  type="button"
                  onClick={() => {
                    setKind('all')
                    setCategory('')
                    setQuery('')
                  }}
                  className="ml-2 inline-flex items-center gap-0.5 font-bold text-ink hover:underline"
                >
                  <X size={14} aria-hidden="true" /> Clear filters
                </button>
              )}
            </p>
            <div className="flex gap-1.5">
              <Button size="sm" variant="secondary" icon={Upload} onClick={() => openSheet({ type: 'import' })}>
                Import
              </Button>
              <Button size="sm" variant="secondary" icon={Download} onClick={exportCsv} disabled={!all.length} aria-label="Download this month as CSV">
                <span className="hidden sm:inline">CSV</span>
              </Button>
            </div>
          </div>

          {groups.length ? (
            <DayGroups groups={groups} onSelect={(t) => openSheet({ type: 'transaction', kind: t.kind, record: t })} />
          ) : (
            <div className="surface">
              {filtering ? (
                <EmptyState icon={Search} title="Nothing matches">
                  Try another word or clear the filters.
                </EmptyState>
              ) : (
                <EmptyState
                  icon={ReceiptIndianRupee}
                  title={`No transactions in ${label}`}
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button size="sm" onClick={() => openSheet({ type: 'transaction', kind: 'expense', date: defaultDate(month) })}>
                        Add expense
                      </Button>
                      <Button size="sm" variant="secondary" icon={Upload} onClick={() => openSheet({ type: 'import' })}>
                        Import statement
                      </Button>
                    </div>
                  }
                >
                  Add them one by one, or import the month from your bank statement.
                </EmptyState>
              )}
            </div>
          )}
        </div>
      ) : (
        <BudgetView plan={plan} label={label} openSheet={openSheet} />
      )}
    </div>
  )
}

function defaultDate(month) {
  const today = new Date()
  if (month === monthKey(today)) return undefined
  return `${month}-01`
}

function Total({ label, value, tone }) {
  return (
    <div className="min-w-0 px-3 py-3.5 md:px-5 md:py-4">
      <dt className="truncate text-[13px] font-semibold text-muted">{label}</dt>
      <dd className={cx('num truncate text-lg font-extrabold md:text-xl', tone)}>{value}</dd>
    </div>
  )
}

function BudgetView({ plan, label, openSheet }) {
  const edit = () => openSheet({ type: 'budget', month: plan.month })
  if (!plan.hasBudget) {
    return (
      <div className="surface">
        <EmptyState icon={Target} title={`No budget for ${label}`} action={<Button onClick={edit}>Set budget</Button>}>
          Decide how much you can spend this month, and optionally a limit per category. Without a budget, the month's income is used.
        </EmptyState>
      </div>
    )
  }
  const rows = plan.categories
  const limited = rows.filter((c) => c.limit > 0)
  const unlimited = rows.filter((c) => !c.limit && c.spent > 0)
  const limitsTotal = limited.reduce((s, c) => s + c.limit, 0)

  return (
    <div className="space-y-6">
      <div className="surface p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-bold text-muted">Budget</p>
            <p className="num text-2xl font-extrabold">{money(plan.available, { whole: true })}</p>
            {plan.budget?.inherited && <p className="text-[13px] text-muted">Carried over from {monthLabel(plan.budget.month, { month: 'long' })}</p>}
          </div>
          <Button size="sm" variant="secondary" icon={Pencil} onClick={edit}>
            Edit
          </Button>
        </div>
        <div className="mt-5">
          <MoneyStrip plan={plan} />
        </div>
        {limited.length > 0 && (
          <p className="mt-4 text-[13px] text-muted">
            Category limits add up to <span className="num font-bold text-ink">{money(limitsTotal, { whole: true })}</span>
            {limitsTotal <= plan.available ? `, leaving ${money(plan.available - limitsTotal, { whole: true })} for everything else.` : `, ${money(limitsTotal - plan.available, { whole: true })} more than the budget.`}
          </p>
        )}
      </div>

      <Section title="Category limits" id="money-limits" action={<LinkButton onClick={edit}>{limited.length ? 'Edit limits' : 'Add limits'}</LinkButton>}>
        {limited.length ? (
          <ul className="surface divide-y divide-line">
            {limited.map((c) => (
              <CategoryRow key={c.name} c={c} />
            ))}
          </ul>
        ) : (
          <p className="surface px-4 py-4 text-sm text-muted">No category limits yet. Add one for categories that tend to run away, like Food or Shopping.</p>
        )}
      </Section>

      {unlimited.length > 0 && (
        <Section title="Other spending" id="money-other">
          <ul className="surface divide-y divide-line">
            {unlimited.map((c) => (
              <CategoryRow key={c.name} c={c} />
            ))}
          </ul>
        </Section>
      )}
      {plan.transfers > 0 && (
        <p className="text-[13px] text-muted">
          {money(plan.transfers, { whole: true })} of transfers between your own accounts is not counted as spending.
        </p>
      )}
    </div>
  )
}

function CategoryRow({ c }) {
  const tone = c.limit > 0 ? (c.over ? 'over' : c.spent / c.limit > 0.85 ? 'warn' : null) : null
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <CategoryIcon name={c.name} size={36} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate font-bold">{c.name}</span>
          <span className="num shrink-0 text-sm">
            <span className={cx('font-bold', c.over && 'text-brick')}>{money(c.spent, { whole: true })}</span>
            {c.limit > 0 && <span className="text-muted"> of {money(c.limit, { whole: true })}</span>}
          </span>
        </div>
        <Progress value={c.limit > 0 ? c.spent : c.share} max={c.limit > 0 ? c.limit : 1} color={categoryMeta(c.name).color} tone={tone} label={`${c.name} spending`} />
        {c.limit > 0 && (
          <p className={cx('text-[12px] font-semibold', c.over ? 'text-brick' : 'text-muted')}>
            {c.over ? `${money(c.spent - c.limit, { whole: true })} over` : `${money(c.limit - c.spent, { whole: true })} left`}
          </p>
        )}
      </div>
    </li>
  )
}
