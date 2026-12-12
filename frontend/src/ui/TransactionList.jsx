import { FileSpreadsheet } from 'lucide-react'
import { CategoryIcon, Amount, cx } from './primitives'
import { dayLabel, money } from './format'

/** Expenses + income as one list, newest first. */
export function mergeTransactions(expenses = [], income = []) {
  return [
    ...expenses.map((r) => ({ ...r, kind: 'expense' })),
    ...income.map((r) => ({ ...r, kind: 'income' }))
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)))
}

export function groupByDay(items) {
  const groups = []
  let current = null
  for (const t of items) {
    if (!current || current.date !== t.date) {
      current = { date: t.date, items: [], out: 0, in: 0 }
      groups.push(current)
    }
    current.items.push(t)
    if (t.category === 'Transfers') continue
    if (t.kind === 'income') current.in += Number(t.amount) || 0
    else current.out += Number(t.amount) || 0
  }
  return groups
}

export function TransactionRow({ t, onClick }) {
  const title = t.description || t.category
  const sub = [t.description ? t.category : null, t.kind === 'expense' ? t.paymentMethod : null].filter(Boolean).join(', ')
  return (
    <li>
      <button
        type="button"
        onClick={() => onClick?.(t)}
        className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken/60 focus-visible:bg-sunken/60"
      >
        <CategoryIcon name={t.category} kind={t.kind} size={38} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-bold">{title}</span>
          <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
            {sub}
            {t.source === 'import' && (
              <span className="inline-flex items-center gap-0.5 text-faint" title="Imported from a bank statement">
                <FileSpreadsheet size={12} aria-hidden="true" />
                <span className="sr-only">Imported</span>
              </span>
            )}
          </span>
        </span>
        <Amount value={t.amount} kind={t.kind} className={cx('text-[15px]', t.category === 'Transfers' && 'text-muted')} />
      </button>
    </li>
  )
}

export function DayGroups({ groups, onSelect, today = new Date() }) {
  return (
    <div className="space-y-4">
      {groups.map((g) => (
        <div key={g.date} className="surface overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <h3 className="text-[13px] font-extrabold text-muted">{dayLabel(g.date, today)}</h3>
            <p className="num text-[13px] font-semibold text-muted">
              {g.out > 0 && <span>−{money(g.out)}</span>}
              {g.out > 0 && g.in > 0 && <span className="px-1.5 text-faint">/</span>}
              {g.in > 0 && <span className="text-leaf">+{money(g.in)}</span>}
            </p>
          </div>
          <ul className="divide-y divide-line">
            {g.items.map((t) => (
              <TransactionRow key={`${t.kind}-${t.id}`} t={t} onClick={onSelect} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  )
}
