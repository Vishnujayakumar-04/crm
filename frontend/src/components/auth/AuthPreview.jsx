import { Upload, WifiOff, MonitorSmartphone } from 'lucide-react'
import MoneyStrip from '../../ui/MoneyStrip'
import { money } from '../../ui/format'
import { monthKey, monthLabel } from '../../utils/portfolioSync'

// An example month drawn with the real Home components: ₹10,000 to spend, two weeks in.
const BUDGET = 10000
const EXAMPLE_DAY = 14
const SPENDING = [
  { name: 'Food', spent: 1420 },
  { name: 'Groceries', spent: 1180 },
  { name: 'Travel', spent: 640 },
  { name: 'Bills', spent: 599 },
  { name: 'Shopping', spent: 380 }
]

const POINTS = [
  [Upload, 'Import statements from SBI, HDFC, ICICI, Axis, Kotak and most cards'],
  [WifiOff, 'Works offline and catches up when you are back online'],
  [MonitorSmartphone, 'Same numbers on the web, Windows and your Android phone']
]

export default function AuthPreview() {
  const now = new Date()
  const month = monthKey(now)
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const exampleToday = new Date(now.getFullYear(), now.getMonth(), EXAMPLE_DAY)
  const spent = SPENDING.reduce((sum, c) => sum + c.spent, 0)
  const left = BUDGET - spent
  const daysLeft = daysInMonth - EXAMPLE_DAY + 1
  const plan = { available: BUDGET, spent, categories: SPENDING, month, daysInMonth }
  const underPace = Math.round((BUDGET * EXAMPLE_DAY) / daysInMonth - spent)

  return (
    <div>
      <p className="text-[2.6rem] font-extrabold leading-[1.08] tracking-[-0.03em] text-ink xl:text-[2.9rem]">
        Know what is left to spend, every day of the month.
      </p>

      <figure className="mt-10 rounded-[22px] border border-line bg-surface p-6 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)]" aria-label="Example of the Home screen">
        <p className="text-sm font-bold text-muted">
          {monthLabel(month, { month: 'long' })} budget <span className="num text-ink">{money(BUDGET)}</span>
        </p>
        <p className="mt-1.5 flex items-baseline gap-2">
          <span className="num text-[3rem] font-extrabold leading-none tracking-[-0.035em] text-ink">{money(left)}</span>
          <span className="text-lg font-extrabold text-muted">left</span>
        </p>
        <div className="mt-6">
          <MoneyStrip plan={plan} today={exampleToday} />
        </div>
        <p className="mt-4 text-sm font-semibold text-muted">
          {money(underPace)} under an even pace for today. You are on track.
        </p>
        <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-line pt-4">
          <div>
            <dt className="text-[13px] font-semibold text-muted">Spent</dt>
            <dd className="num text-[17px] font-extrabold text-ink">{money(spent)}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-semibold text-muted">Per day</dt>
            <dd className="num text-[17px] font-extrabold text-ink">{money(Math.floor(left / daysLeft))}</dd>
          </div>
          <div>
            <dt className="text-[13px] font-semibold text-muted">Days left</dt>
            <dd className="num text-[17px] font-extrabold text-ink">{daysLeft}</dd>
          </div>
        </dl>
      </figure>

      <ul className="mt-10 space-y-3.5">
        {POINTS.map(([Icon, text]) => (
          <li key={text} className="flex items-center gap-3 text-[15px] font-semibold text-muted">
            <Icon size={18} className="shrink-0 text-faint" aria-hidden="true" />
            {text}
          </li>
        ))}
      </ul>
    </div>
  )
}
