import { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, AreaChart, Area } from 'recharts'
import { ChevronLeft, ChevronRight, Camera, ChartColumn, LineChart } from 'lucide-react'
import { Section, IconButton, EmptyState, Button, CategoryIcon, Progress, cx } from '../ui/primitives'
import { useChartColors, axisProps } from '../ui/chartTheme'
import { categoryMeta } from '../ui/categories'
import { money, compactMoney, shortDate } from '../ui/format'
import { computeMonthPlan, monthKey, monthLabel, shiftMonth } from '../utils/portfolioSync'

export default function InsightsScreen({ data, summary, actions }) {
  const c = useChartColors()
  const current = monthKey()
  const [month, setMonth] = useState(current)

  const months = useMemo(() => {
    const list = []
    for (let i = 5; i >= 0; i--) {
      const m = shiftMonth(current, -i)
      const p = computeMonthPlan(data, m)
      list.push({ month: m, label: monthLabel(m, { month: 'short' }), spent: p.spent, income: p.earned })
    }
    return list
  }, [data.expenses, data.income, current])
  const hasCashData = months.some((m) => m.spent > 0 || m.income > 0)

  const plan = useMemo(() => computeMonthPlan(data, month), [data, month])
  const prevPlan = useMemo(() => computeMonthPlan(data, shiftMonth(month, -1)), [data, month])
  const prevBy = Object.fromEntries(prevPlan.categories.map((x) => [x.name, x.spent]))

  // Average of the last three complete months that had any spending
  const complete = months.filter((m) => m.month < current && m.spent > 0).slice(-3)
  const avgSpend = complete.length ? complete.reduce((s, m) => s + m.spent, 0) / complete.length : 0
  const savingsRate = plan.earned > 0 ? (plan.earned - plan.spent) / plan.earned : null

  const places = useMemo(() => {
    const map = new Map()
    for (const e of plan.expenses) {
      if (e.category === 'Transfers') continue
      const name = (e.description || e.category).trim()
      const key = name.toLowerCase()
      const row = map.get(key) || { name, total: 0, count: 0, category: e.category }
      row.total += Number(e.amount) || 0
      row.count += 1
      map.set(key, row)
    }
    return [...map.values()].sort((a, b) => b.total - a.total).slice(0, 5)
  }, [plan])

  const trend = useMemo(() => {
    const byDay = new Map()
    for (const h of data.history) {
      if (!h.day) continue
      const prev = byDay.get(h.day)
      if (!prev || (h.timestamp || 0) > (prev.timestamp || 0)) byDay.set(h.day, h)
    }
    return [...byDay.values()].sort((a, b) => (a.day < b.day ? -1 : 1)).map((h) => ({ day: h.day, t: new Date(`${h.day}T12:00:00`).getTime(), label: shortDate(h.day).replace(/ \d{4}$/, ''), netWorth: Math.round(h.netWorth) }))
  }, [data.history])

  const spentCats = plan.categories.filter((x) => x.spent > 0)
  const maxCat = spentCats[0]?.spent || 1

  return (
    <div className="space-y-9">
      <h1 className="hidden text-title md:block">Insights</h1>

      {/* Income vs spending */}
      <Section title="Income and spending" id="ins-flow" action={<span className="text-sm text-muted">Last 6 months</span>}>
        <div className="surface p-4 md:p-5">
          {hasCashData ? (
            <>
              <ul className="mb-3 flex gap-4 text-[13px] font-semibold text-muted" aria-label="Legend">
                <li className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.ink }} aria-hidden="true" /> Spent
                </li>
                <li className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: c.leaf }} aria-hidden="true" /> Income
                </li>
              </ul>
              <div className="h-56 md:h-64" role="img" aria-label="Bar chart of income and spending for the last six months; table below">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={months} barGap={2} barCategoryGap="28%" margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={c.line} />
                    <XAxis dataKey="label" {...axisProps(c)} />
                    <YAxis {...axisProps(c)} width={52} tickFormatter={compactMoney} />
                    <Tooltip cursor={{ fill: c.sunken }} content={<FlowTooltip />} />
                    <Bar dataKey="spent" name="Spent" fill={c.ink} radius={[4, 4, 0, 0]} maxBarSize={22} />
                    <Bar dataKey="income" name="Income" fill={c.leaf} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer font-bold text-muted hover:text-ink">Show as table</summary>
                <table className="num mt-2 w-full text-left text-sm">
                  <thead className="text-muted">
                    <tr>
                      <th className="py-1 font-semibold">Month</th>
                      <th className="py-1 text-right font-semibold">Spent</th>
                      <th className="py-1 text-right font-semibold">Income</th>
                      <th className="py-1 text-right font-semibold">Kept</th>
                    </tr>
                  </thead>
                  <tbody>
                    {months.map((m) => (
                      <tr key={m.month} className="border-t border-line">
                        <td className="py-1.5">{monthLabel(m.month, { month: 'short', year: 'numeric' })}</td>
                        <td className="py-1.5 text-right">{money(m.spent, { whole: true })}</td>
                        <td className="py-1.5 text-right">{money(m.income, { whole: true })}</td>
                        <td className={cx('py-1.5 text-right font-bold', m.income - m.spent < 0 && 'text-brick')}>{money(m.income - m.spent, { whole: true })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </>
          ) : (
            <EmptyState icon={ChartColumn} title="Nothing to compare yet">
              Add or import transactions and this chart fills in month by month.
            </EmptyState>
          )}
        </div>
        {hasCashData && (
          <dl className="grid grid-cols-2 gap-3">
            <div className="surface p-4">
              <dt className="text-[13px] font-semibold text-muted">Average monthly spending</dt>
              <dd className="num mt-0.5 text-xl font-extrabold">{avgSpend ? money(avgSpend, { whole: true }) : '—'}</dd>
              <dd className="text-[12px] text-faint">{complete.length ? `Last ${complete.length} full month${complete.length === 1 ? '' : 's'}` : 'Needs one full month'}</dd>
            </div>
            <div className="surface p-4">
              <dt className="text-[13px] font-semibold text-muted">Kept from income, {monthLabel(month, { month: 'short' })}</dt>
              <dd className={cx('num mt-0.5 text-xl font-extrabold', savingsRate !== null && savingsRate < 0 && 'text-brick')}>{savingsRate === null ? '—' : `${Math.round(savingsRate * 100)}%`}</dd>
              <dd className="text-[12px] text-faint">{savingsRate === null ? 'No income recorded' : money(plan.earned - plan.spent, { whole: true })}</dd>
            </div>
          </dl>
        )}
      </Section>

      {/* Month breakdown */}
      <Section
        title="Where the money went"
        id="ins-cats"
        action={
          <div className="flex items-center">
            <IconButton icon={ChevronLeft} label="Previous month" size={34} onClick={() => setMonth(shiftMonth(month, -1))} />
            <span className="min-w-[8ch] text-center text-sm font-bold">{monthLabel(month, { month: 'short', year: 'numeric' })}</span>
            <IconButton icon={ChevronRight} label="Next month" size={34} onClick={() => setMonth(shiftMonth(month, 1))} disabled={month >= current} className="disabled:opacity-30" />
          </div>
        }
      >
        {spentCats.length ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <ul className="surface divide-y divide-line">
              {spentCats.map((x) => {
                const before = prevBy[x.name] || 0
                const diff = x.spent - before
                return (
                  <li key={x.name} className="flex items-center gap-3 px-4 py-3">
                    <CategoryIcon name={x.name} size={34} />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-bold">{x.name}</span>
                        <span className="num shrink-0 font-bold">{money(x.spent, { whole: true })}</span>
                      </div>
                      <Progress value={x.spent} max={maxCat} color={categoryMeta(x.name).color} height={5} label={`${x.name} share`} />
                      <p className="num text-[12px] text-muted">
                        {Math.round(x.share * 100)}% of spending
                        {before > 0 ? (Math.round(diff) === 0 ? `, same as ${monthLabel(shiftMonth(month, -1), { month: 'short' })}` : `, ${diff > 0 ? '+' : '−'}${money(Math.abs(diff), { whole: true })} vs ${monthLabel(shiftMonth(month, -1), { month: 'short' })}`) : ''}
                      </p>
                    </div>
                  </li>
                )
              })}
            </ul>
            <div className="surface h-fit">
              <h3 className="border-b border-line px-4 py-3 text-[15px] font-extrabold">Top places</h3>
              <ol className="divide-y divide-line">
                {places.map((p) => (
                  <li key={p.name} className="flex items-center gap-3 px-4 py-3">
                    <CategoryIcon name={p.category} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{p.name}</span>
                      <span className="block text-[12px] text-muted">
                        {p.count} time{p.count === 1 ? '' : 's'}
                      </span>
                    </span>
                    <span className="num font-bold">{money(p.total, { whole: true })}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        ) : (
          <div className="surface">
            <EmptyState icon={ChartColumn} title={`No spending in ${monthLabel(month)}`} />
          </div>
        )}
      </Section>

      {/* Net worth trend */}
      <Section
        title="Net worth over time"
        id="ins-networth"
        action={
          <Button size="sm" variant="secondary" icon={Camera} onClick={() => actions.recordSnapshot()} disabled={!summary.netWorth}>
            Record today
          </Button>
        }
      >
        <div className="surface p-4 md:p-5">
          <p className="num text-2xl font-extrabold">{money(summary.netWorth, { whole: true })}</p>
          {trend.length >= 2 ? (
            <>
              <TrendDelta trend={trend} />
              <div className="mt-4 h-52" role="img" aria-label={`Net worth from ${trend[0].label} to ${trend[trend.length - 1].label}`}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trend} margin={{ top: 6, right: 16, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="nw-fill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor={c.ink} stopOpacity={0.12} />
                        <stop offset="100%" stopColor={c.ink} stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid vertical={false} stroke={c.line} />
                    <XAxis dataKey="t" type="number" scale="time" domain={['dataMin', 'dataMax']} {...axisProps(c)} minTickGap={32} tickFormatter={(t) => new Date(t).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })} />
                    <YAxis {...axisProps(c)} width={52} tickFormatter={compactMoney} domain={['auto', 'auto']} />
                    <Tooltip cursor={{ stroke: c.faint, strokeWidth: 1 }} content={<TrendTooltip />} />
                    <Area type="linear" dataKey="netWorth" stroke={c.ink} strokeWidth={2} fill="url(#nw-fill)" dot={false} activeDot={{ r: 4, fill: c.ink, stroke: c.surface, strokeWidth: 2 }} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </>
          ) : (
            <EmptyState icon={LineChart} title="The trend appears after two days" className="!py-6">
              Your net worth is recorded once a day while you use the app, so this line builds up on its own.
            </EmptyState>
          )}
        </div>
      </Section>
    </div>
  )
}

function TrendDelta({ trend }) {
  const first = trend[0].netWorth
  const last = trend[trend.length - 1].netWorth
  const diff = last - first
  return (
    <p className="text-sm text-muted">
      <span className={cx('num font-bold', diff > 0 ? 'text-leaf' : diff < 0 ? 'text-brick' : 'text-ink')}>{money(diff, { whole: true, sign: true })}</span> since {trend[0].label}
    </p>
  )
}

function TooltipBox({ children }) {
  return <div className="rounded-xl border border-line bg-surface px-3 py-2 text-[13px] shadow-lift">{children}</div>
}

function FlowTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <TooltipBox>
      <p className="mb-1 font-extrabold text-ink">{label}</p>
      <p className="num text-muted">
        Spent <span className="font-bold text-ink">{money(row.spent, { whole: true })}</span>
      </p>
      <p className="num text-muted">
        Income <span className="font-bold text-ink">{money(row.income, { whole: true })}</span>
      </p>
    </TooltipBox>
  )
}

function TrendTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const row = payload[0].payload
  return (
    <TooltipBox>
      <p className="font-bold text-muted">{shortDate(row.day)}</p>
      <p className="num font-extrabold text-ink">{money(row.netWorth, { whole: true })}</p>
    </TooltipBox>
  )
}
