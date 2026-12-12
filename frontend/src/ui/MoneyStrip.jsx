import { categoryMeta } from './categories'
import { money } from './format'

/**
 * The month's money as one bar. Each category you spent on takes its share of the bar;
 * what is left stays empty. The tick marks how much you'd have spent by today at an even pace.
 */
export default function MoneyStrip({ plan, today = new Date(), showLegend = true, height = 14 }) {
  const { available, spent, categories, month, daysInMonth } = plan
  const scale = Math.max(available, spent, 1)
  const spentCats = categories.filter((c) => c.spent > 0)
  const isCurrent = month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  const pace = isCurrent && available > 0 ? (available * today.getDate()) / daysInMonth : null
  const paceLeft = pace !== null ? Math.min(pace / scale, 1) : null
  const budgetLine = spent > available && available > 0 ? available / scale : null

  // Four named categories keep their colour; the rest fold into one neutral segment
  const legend = spentCats.slice(0, 4)
  const restTotal = spentCats.slice(4).reduce((sum, c) => sum + c.spent, 0)
  const segments = restTotal > 0 ? [...legend, { name: 'Everything else', spent: restTotal, rest: true }] : legend

  return (
    <div>
      <div className="relative" style={{ paddingTop: paceLeft !== null ? 18 : 0 }}>
        {paceLeft !== null && (
          <div className="absolute top-0 -translate-x-1/2 text-[11px] font-bold text-muted" style={{ left: `${Math.min(Math.max(paceLeft * 100, 6), 94)}%` }} aria-hidden="true">
            Today
          </div>
        )}
        <div
          className="relative flex w-full overflow-hidden rounded-full bg-sunken"
          style={{ height }}
          role="img"
          aria-label={`${money(spent, { whole: true })} spent of ${money(available, { whole: true })}`}
        >
          <div className="anim-strip flex h-full w-full">
            {segments.map((c) => (
              <div
                key={c.name}
                title={`${c.name}: ${money(c.spent)}`}
                className="h-full border-r-2 border-surface last:border-r-0"
                style={{ width: `${(c.spent / scale) * 100}%`, minWidth: 3, backgroundColor: c.rest ? 'rgb(var(--faint))' : categoryMeta(c.name).color }}
              />
            ))}
          </div>
        </div>
        {paceLeft !== null && (
          <div className="absolute w-0.5 rounded-full bg-ink" style={{ left: `calc(${paceLeft * 100}% - 1px)`, top: 14, height: height + 8 }} aria-hidden="true" />
        )}
        {budgetLine !== null && (
          <div className="absolute w-[3px] rounded-full bg-brick" style={{ left: `calc(${budgetLine * 100}% - 1.5px)`, bottom: -4, height: height + 8 }} aria-hidden="true" />
        )}
      </div>
      {showLegend && legend.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
          {segments.map((c) => (
            <li key={c.name} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: c.rest ? 'rgb(var(--faint))' : categoryMeta(c.name).color }} aria-hidden="true" />
              <span className="font-semibold text-ink">{c.name}</span>
              <span className="num text-muted">{money(c.spent, { whole: true })}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
