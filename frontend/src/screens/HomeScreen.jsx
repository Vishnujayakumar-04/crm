import { useMemo } from 'react'
import { ArrowUpRight, ArrowDownLeft, Upload, Pencil, ReceiptIndianRupee, ChevronRight, CalendarClock, Target } from 'lucide-react'
import MoneyStrip from '../ui/MoneyStrip'
import { Section, LinkButton, EmptyState, Progress, CategoryIcon, Button, cx } from '../ui/primitives'
import { money, percent, greeting, shortDate } from '../ui/format'
import { mergeTransactions, groupByDay, DayGroups } from '../ui/TransactionList'
import { categoryMeta } from '../ui/categories'
import { monthLabel, monthKey } from '../utils/portfolioSync'
import { getDaysRemaining } from '../utils/storage'

export default function HomeScreen({ data, plan, summary, openSheet, go, userName }) {
  const today = new Date()
  const monthName = monthLabel(plan.month, { month: 'long' })
  const recent = useMemo(() => groupByDay(mergeTransactions(data.expenses, data.income).slice(0, 6)), [data.expenses, data.income])
  const hasAnyTransactions = data.expenses.length + data.income.length > 0
  const maturing = useMemo(
    () =>
      data.savings
        .filter((s) => s.maturity && s.type !== 'Savings Account')
        .map((s) => ({ ...s, days: getDaysRemaining(s.maturity) }))
        .filter((s) => s.days !== null && s.days >= 0 && s.days <= 90)
        .sort((a, b) => a.days - b.days),
    [data.savings]
  )
  const firstName = String(userName).split(' ')[0]
  const openEdit = (t) => openSheet({ type: 'transaction', kind: t.kind, record: t })

  return (
    <div className="space-y-8">
      <div className="hidden md:block">
        <p className="text-sm font-semibold text-muted">{today.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="mt-0.5 text-title">
          {greeting(today)}, {firstName}
        </h1>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <MonthHero plan={plan} monthName={monthName} openSheet={openSheet} />

          <div className="grid grid-cols-3 gap-2.5">
            <QuickAction icon={ArrowUpRight} label="Add expense" onClick={() => openSheet({ type: 'transaction', kind: 'expense' })} />
            <QuickAction icon={ArrowDownLeft} label="Add income" onClick={() => openSheet({ type: 'transaction', kind: 'income' })} />
            <QuickAction icon={Upload} label="Import statement" onClick={() => openSheet({ type: 'import' })} />
          </div>

          <CategoryBudgets plan={plan} openSheet={openSheet} />
        </div>

        <div className="space-y-8">
          <Section title="Recent" id="home-recent" action={hasAnyTransactions && <LinkButton onClick={() => go('money')}>See all</LinkButton>}>
            {hasAnyTransactions ? (
              <DayGroups groups={recent} onSelect={openEdit} today={today} />
            ) : (
              <div className="surface">
                <EmptyState icon={ReceiptIndianRupee} title="No transactions yet" action={<Button size="sm" variant="secondary" icon={Upload} onClick={() => openSheet({ type: 'import' })}>Import a bank statement</Button>}>
                  Add what you spend with the + button, or import your bank statement to fill in the month at once.
                </EmptyState>
              </div>
            )}
          </Section>

          <button type="button" onClick={() => go('wealth')} className="surface flex w-full items-center gap-4 p-4 text-left transition-colors hover:bg-sunken/50">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-muted">Net worth</span>
              <span className="num mt-0.5 block text-2xl font-extrabold tracking-tight">{money(summary.netWorth, { whole: true })}</span>
              <span className="mt-0.5 block text-[13px] text-muted">
                {summary.invested > 0 ? (
                  <>
                    Investments{' '}
                    <span className={cx('num font-bold', summary.gain >= 0 ? 'text-leaf' : 'text-brick')}>
                      {money(summary.gain, { whole: true, sign: true })} ({percent(summary.gainPercent)})
                    </span>
                  </>
                ) : (
                  'Add investments and savings to track your net worth'
                )}
              </span>
            </span>
            <ChevronRight size={20} className="text-faint" aria-hidden="true" />
          </button>

          {maturing.length > 0 && (
            <Section title="Maturing soon" id="home-maturing">
              <ul className="surface divide-y divide-line">
                {maturing.slice(0, 3).map((s) => (
                  <li key={s.id}>
                    <button type="button" onClick={() => openSheet({ type: 'saving', record: s })} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-sunken/60">
                      <span className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-sunken text-muted">
                        <CalendarClock size={18} aria-hidden="true" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">{s.name}</span>
                        <span className="block text-[13px] text-muted">
                          {shortDate(s.maturity)}, {s.days === 0 ? 'today' : `in ${s.days} day${s.days === 1 ? '' : 's'}`}
                        </span>
                      </span>
                      <span className="num font-bold">{money(s.amount, { whole: true })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </div>
    </div>
  )
}

function MonthHero({ plan, monthName, openSheet }) {
  const editBudget = () => openSheet({ type: 'budget', month: plan.month })

  if (!plan.hasBudget && plan.earned <= 0) {
    return (
      <div className="surface p-5 md:p-6">
        <p className="text-sm font-bold text-muted">{monthName}</p>
        <h2 className="mt-1 text-title">How much do you have to spend this month?</h2>
        <p className="mt-2 max-w-md text-[15px] text-muted">
          Set an amount, for example ₹10,000, and every expense you add or import is taken from it. You will always see what is left and how much you can spend per day.
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button icon={Target} onClick={editBudget}>
            Set {monthName} budget
          </Button>
          <Button variant="secondary" icon={ArrowDownLeft} onClick={() => openSheet({ type: 'transaction', kind: 'income' })}>
            Add income instead
          </Button>
        </div>
        {plan.spent > 0 && (
          <p className="mt-4 text-sm text-muted">
            Spent so far: <span className="num font-bold text-ink">{money(plan.spent)}</span>
          </p>
        )}
      </div>
    )
  }

  const over = plan.left < 0
  const sourceLabel = plan.hasBudget ? `${monthName} budget` : `${monthName} income`
  return (
    <div className="surface p-5 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-muted">
            {sourceLabel} <span className="num text-ink">{money(plan.available, { whole: true })}</span>
          </p>
          <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
            <span className={cx('num text-hero', over ? 'text-brick' : 'text-ink')}>{money(Math.abs(plan.left), { whole: true })}</span>
            <span className="text-xl font-extrabold text-muted">{over ? 'over budget' : 'left'}</span>
          </p>
        </div>
        <button type="button" onClick={editBudget} className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-bold text-muted hover:bg-sunken hover:text-ink">
          <Pencil size={15} aria-hidden="true" />
          {plan.hasBudget ? 'Edit' : 'Set budget'}
        </button>
      </div>

      <div className="mt-6">
        <MoneyStrip plan={plan} />
      </div>
      <PaceNote plan={plan} />

      <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
        <Stat label="Spent" value={money(plan.spent, { whole: true })} />
        <Stat
          label="Per day"
          value={plan.daysLeft > 0 && plan.left > 0 ? money(plan.perDay, { whole: true }) : '₹0'}
          hint={plan.daysLeft > 0 ? `for ${plan.daysLeft} day${plan.daysLeft === 1 ? '' : 's'}` : null}
        />
        <Stat label={plan.hasBudget ? 'Income' : 'Used'} value={plan.hasBudget ? money(plan.earned, { whole: true }) : `${Math.round(plan.usedRatio * 100)}%`} />
      </dl>
      {plan.budget?.inherited && (
        <p className="mt-3 text-[13px] text-muted">
          Carried over from {monthLabel(plan.budget.month, { month: 'long' })}. Edit it to set a different amount for this month.
        </p>
      )}
    </div>
  )
}

/** Compares spending with an even spread of the budget across the month. */
function PaceNote({ plan }) {
  const today = new Date()
  if (plan.month !== monthKey(today) || plan.available <= 0 || plan.overspent) return null
  const expected = (plan.available * today.getDate()) / plan.daysInMonth
  const diff = Math.round(plan.spent - expected)
  if (Math.abs(diff) < 1) return null
  return (
    <p className={cx('mt-3 text-[13px] font-semibold', diff > 0 ? 'text-amber' : 'text-muted')}>
      {diff > 0
        ? `${money(diff, { whole: true })} ahead of an even pace for today. Keep to ${money(plan.perDay, { whole: true })} a day to stay within budget.`
        : `${money(-diff, { whole: true })} under an even pace for today. You are on track.`}
    </p>
  )
}

function Stat({ label, value, hint }) {
  return (
    <div className="min-w-0">
      <dt className="text-[13px] font-semibold text-muted">{label}</dt>
      <dd className="num truncate text-[17px] font-extrabold">
        {value}
        {hint && <span className="block text-[12px] font-semibold text-faint md:ml-1 md:inline">{hint}</span>}
      </dd>
    </div>
  )
}

function QuickAction({ icon: Icon, label, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="surface flex flex-col items-start gap-3 p-3.5 text-left text-sm font-bold leading-tight transition-colors hover:bg-sunken/50 md:flex-row md:items-center md:p-4"
    >
      <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sunken text-ink">
        <Icon size={18} strokeWidth={2.2} aria-hidden="true" />
      </span>
      {label}
    </button>
  )
}

function CategoryBudgets({ plan, openSheet }) {
  const rows = plan.categories.filter((c) => c.spent > 0 || c.limit > 0).slice(0, 6)
  if (!rows.length) return null
  const hasLimits = rows.some((c) => c.limit > 0)
  return (
    <Section
      title="Where it went"
      id="home-categories"
      action={<LinkButton onClick={() => openSheet({ type: 'budget', month: plan.month })}>{hasLimits ? 'Edit limits' : 'Set limits'}</LinkButton>}
    >
      <ul className="surface divide-y divide-line">
        {rows.map((c) => {
          const tone = c.limit > 0 ? (c.over ? 'over' : c.spent / c.limit > 0.85 ? 'warn' : null) : null
          return (
            <li key={c.name} className="flex items-center gap-3 px-4 py-3">
              <CategoryIcon name={c.name} size={36} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate font-bold">{c.name}</span>
                  <span className="num shrink-0 text-sm">
                    <span className={cx('font-bold', c.over && 'text-brick')}>{money(c.spent, { whole: true })}</span>
                    {c.limit > 0 && <span className="text-muted"> of {money(c.limit, { whole: true })}</span>}
                  </span>
                </div>
                <Progress
                  value={c.limit > 0 ? c.spent : c.share}
                  max={c.limit > 0 ? c.limit : 1}
                  color={categoryMeta(c.name).color}
                  tone={tone}
                  label={`${c.name} spending`}
                />
                {c.over && <p className="text-[12px] font-bold text-brick">{money(c.spent - c.limit, { whole: true })} over the limit</p>}
              </div>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

