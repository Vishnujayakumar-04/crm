import { useMemo, useState } from 'react'
import { Plus, TrendingUp, Landmark, ChartPie } from 'lucide-react'
import { Segmented, Button, EmptyState, cx } from '../ui/primitives'
import { ASSET_COLORS } from '../ui/categories'
import { money, percent, shortDate } from '../ui/format'
import { getDaysRemaining } from '../utils/storage'

export default function WealthScreen({ data, summary, openSheet }) {
  const [view, setView] = useState('investments')

  const holdings = useMemo(
    () =>
      data.holdings
        .map((h) => {
          const price = Number(h.current) || Number(h.buy) || 0
          const value = (Number(h.qty) || 0) * price
          const invested = (Number(h.qty) || 0) * (Number(h.buy) || 0)
          return { ...h, value, invested, gain: value - invested, gainPct: invested ? ((value - invested) / invested) * 100 : 0 }
        })
        .sort((a, b) => b.value - a.value),
    [data.holdings]
  )
  const savings = useMemo(() => [...data.savings].sort((a, b) => (Number(b.amount) || 0) - (Number(a.amount) || 0)), [data.savings])

  const allocation = useMemo(() => {
    const map = new Map()
    for (const h of holdings) map.set(h.type, (map.get(h.type) || 0) + h.value)
    for (const s of savings) map.set(s.type, (map.get(s.type) || 0) + (Number(s.amount) || 0))
    const total = [...map.values()].reduce((a, b) => a + b, 0)
    return [...map.entries()]
      .filter(([, v]) => v > 0)
      .map(([name, value]) => ({ name, value, share: total ? value / total : 0 }))
      .sort((a, b) => b.value - a.value)
  }, [holdings, savings])

  const empty = !holdings.length && !savings.length

  return (
    <div className="space-y-6">
      <h1 className="hidden text-title md:block">Wealth</h1>

      <div className="surface p-5 md:p-6">
        <p className="text-sm font-bold text-muted">Net worth</p>
        <p className="num text-hero">{money(summary.netWorth, { whole: true })}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line pt-4 md:grid-cols-3">
          <div>
            <dt className="text-[13px] font-semibold text-muted">Investments</dt>
            <dd className="num text-lg font-extrabold">{money(summary.current, { whole: true })}</dd>
            {summary.invested > 0 && (
              <dd className={cx('num text-[13px] font-bold', summary.gain >= 0 ? 'text-leaf' : 'text-brick')}>
                {money(summary.gain, { whole: true, sign: true })} ({percent(summary.gainPercent)})
              </dd>
            )}
          </div>
          <div>
            <dt className="text-[13px] font-semibold text-muted">Savings and deposits</dt>
            <dd className="num text-lg font-extrabold">{money(summary.savings, { whole: true })}</dd>
          </div>
          <div className="hidden md:block">
            <dt className="text-[13px] font-semibold text-muted">Invested amount</dt>
            <dd className="num text-lg font-extrabold">{money(summary.invested, { whole: true })}</dd>
          </div>
        </dl>
        {allocation.length > 0 && <AllocationBar allocation={allocation} className="mt-5" />}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmented
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { value: 'investments', label: 'Investments' },
            { value: 'savings', label: 'Savings' },
            { value: 'allocation', label: 'Mix' }
          ]}
          className="w-full md:w-96"
        />
        {view !== 'allocation' && !empty && (
          <Button
            size="sm"
            variant="secondary"
            icon={Plus}
            onClick={() => openSheet({ type: view === 'investments' ? 'holding' : 'saving' })}
            className="ml-auto"
          >
            {view === 'investments' ? 'Add investment' : 'Add savings'}
          </Button>
        )}
      </div>

      {view === 'investments' &&
        (holdings.length ? (
          <ul className="surface divide-y divide-line">
            {holdings.map((h) => (
              <li key={h.id}>
                <button type="button" onClick={() => openSheet({ type: 'holding', record: h })} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-sunken/60">
                  <TypeMark type={h.type} label={h.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{h.name}</span>
                    <span className="num block truncate text-[13px] text-muted">
                      {h.type}, {fmtQty(h.qty)} at {money(h.current || h.buy)}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="num block font-bold">{money(h.value, { whole: true })}</span>
                    <span className={cx('num block text-[13px] font-bold', h.gain > 0 ? 'text-leaf' : h.gain < 0 ? 'text-brick' : 'text-muted')}>{percent(h.gainPct)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="surface">
            <EmptyState icon={TrendingUp} title="No investments yet" action={<Button icon={Plus} onClick={() => openSheet({ type: 'holding' })}>Add investment</Button>}>
              Add shares, mutual funds, ETFs or gold with the price you bought at. Update the current price when you check, and the gain is worked out for you.
            </EmptyState>
          </div>
        ))}

      {view === 'savings' &&
        (savings.length ? (
          <ul className="surface divide-y divide-line">
            {savings.map((s) => {
              const days = s.maturity ? getDaysRemaining(s.maturity) : null
              return (
                <li key={s.id}>
                  <button type="button" onClick={() => openSheet({ type: 'saving', record: s })} className="flex w-full items-center gap-3 px-4 py-3.5 text-left hover:bg-sunken/60">
                    <TypeMark type={s.type} label={s.name} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{s.name}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {s.type}
                        {s.interest ? `, ${s.interest}% a year` : ''}
                        {s.maturity ? `, ${days !== null && days < 0 ? 'matured' : 'matures'} ${shortDate(s.maturity)}` : ''}
                      </span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="num block font-bold">{money(s.amount, { whole: true })}</span>
                      {days !== null && days >= 0 && days <= 60 && <span className="block text-[12px] font-bold text-amber">in {days} day{days === 1 ? '' : 's'}</span>}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        ) : (
          <div className="surface">
            <EmptyState icon={Landmark} title="No savings or deposits yet" action={<Button icon={Plus} onClick={() => openSheet({ type: 'saving' })}>Add savings</Button>}>
              Add bank balances, fixed deposits, RDs and PPF. Deposits show their maturity date and estimated value.
            </EmptyState>
          </div>
        ))}

      {view === 'allocation' &&
        (allocation.length ? (
          <div className="surface">
            <table className="num w-full text-left text-[15px]">
              <caption className="sr-only">How your net worth is split</caption>
              <thead>
                <tr className="border-b border-line text-[13px] text-muted">
                  <th className="px-4 py-2.5 font-semibold">Type</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Amount</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Share</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {allocation.map((a) => (
                  <tr key={a.name}>
                    <td className="px-4 py-3">
                      <span className="flex items-center gap-2.5 font-bold">
                        <span className="h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: ASSET_COLORS[a.name] || ASSET_COLORS.Other }} aria-hidden="true" />
                        {a.name}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold">{money(a.value, { whole: true })}</td>
                    <td className="px-4 py-3 text-right font-bold">{(a.share * 100).toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="surface">
            <EmptyState icon={ChartPie} title="Nothing to split yet">
              Once you add investments or savings, this shows how your money is spread across them.
            </EmptyState>
          </div>
        ))}
    </div>
  )
}

function fmtQty(q) {
  const n = Number(q) || 0
  return `${n.toLocaleString('en-IN', { maximumFractionDigits: 3 })} unit${n === 1 ? '' : 's'}`
}

function TypeMark({ type, label }) {
  const color = ASSET_COLORS[type] || ASSET_COLORS.Other
  const letters = String(label || type)
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .slice(0, 2)
    .toUpperCase()
  return (
    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[13px] font-extrabold" style={{ backgroundColor: `${color}1f`, color }} aria-hidden="true">
      {letters || '•'}
    </span>
  )
}

/** One bar split by asset type, named underneath (same visual language as the money strip). */
function AllocationBar({ allocation, className }) {
  return (
    <div className={className}>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-sunken" role="img" aria-label={allocation.map((a) => `${a.name} ${(a.share * 100).toFixed(0)}%`).join(', ')}>
        {allocation.map((a) => (
          <div
            key={a.name}
            title={`${a.name}: ${money(a.value, { whole: true })}`}
            className="h-full border-r-2 border-surface last:border-r-0"
            style={{ width: `${a.share * 100}%`, minWidth: 3, backgroundColor: ASSET_COLORS[a.name] || ASSET_COLORS.Other }}
          />
        ))}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {allocation.map((a) => (
          <li key={a.name} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: ASSET_COLORS[a.name] || ASSET_COLORS.Other }} aria-hidden="true" />
            <span className="font-semibold">{a.name}</span>
            <span className="num text-muted">{Math.round(a.share * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
