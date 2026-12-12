import { useMemo, useRef, useState } from 'react'
import { FileSpreadsheet, Upload, ChevronDown, ArrowLeft, Loader2 } from 'lucide-react'
import { Sheet, Button, Field, TextInput, Segmented, SelectInput, cx } from '../ui/primitives'
import { categoriesFor } from '../ui/categories'
import { money, shortDate } from '../ui/format'
import { readStatementFile, parseStatementRows, toRecords, ACCEPTED_STATEMENT_TYPES } from '../utils/statementImport'
import { newId } from '../utils/portfolioSync'

const BANK_TIPS = [
  ['SBI', 'YONO or onlinesbi.sbi: Account statement, pick the dates, download as Excel.'],
  ['HDFC Bank', 'NetBanking: Accounts, Account statement, choose the period, download as XLS or Delimited.'],
  ['ICICI Bank', 'iMobile or NetBanking: Accounts, Statement, download as XLS.'],
  ['Axis Bank', 'Internet banking: Accounts, Statement, download as Excel or CSV.'],
  ['Kotak', 'Net banking: Account statement, download as CSV or Excel.'],
  ['Credit cards', 'Most card portals offer CSV or Excel under Statements. PDF statements cannot be read; use Excel or CSV.']
]

export default function ImportSheet({ open, data, onClose, onImport }) {
  const [step, setStep] = useState('pick')
  const [account, setAccount] = useState('')
  const [fileName, setFileName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState([])
  const [skipped, setSkipped] = useState(0)
  const [filter, setFilter] = useState('new')
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef(null)

  async function handleFile(file) {
    if (!file) return
    setError('')
    setLoading(true)
    setFileName(file.name)
    try {
      const table = await readStatementFile(file)
      const result = parseStatementRows(table, { existing: { expenses: data.expenses, income: data.income } })
      if (result.error) throw new Error(result.error)
      setRows(result.transactions)
      setSkipped(result.skipped)
      setFilter(result.transactions.some((t) => t.include) ? 'new' : 'all')
      setStep('review')
    } catch (err) {
      setError(err?.message || 'This file could not be read.')
    } finally {
      setLoading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const counts = useMemo(() => {
    const included = rows.filter((r) => r.include)
    return {
      total: rows.length,
      included: included.length,
      dupes: rows.filter((r) => r.duplicate || r.possibleDuplicate).length,
      out: included.filter((r) => r.type === 'expense' && r.category !== 'Transfers').reduce((s, r) => s + r.amount, 0),
      in: included.filter((r) => r.type === 'income' && r.category !== 'Transfers').reduce((s, r) => s + r.amount, 0)
    }
  }, [rows])

  const shown = useMemo(() => {
    if (filter === 'new') return rows.filter((r) => !r.duplicate && !r.possibleDuplicate)
    if (filter === 'dupes') return rows.filter((r) => r.duplicate || r.possibleDuplicate)
    return rows
  }, [rows, filter])

  const setRow = (key, patch) => setRows((list) => list.map((r) => (r.key === key ? { ...r, ...patch } : r)))
  const allShownIncluded = shown.length > 0 && shown.every((r) => r.include)
  const toggleAllShown = () => {
    const keys = new Set(shown.map((r) => r.key))
    setRows((list) => list.map((r) => (keys.has(r.key) ? { ...r, include: !allShownIncluded } : r)))
  }

  function doImport() {
    const records = toRecords(rows, { account: account.trim(), newId })
    onImport(records)
    onClose()
  }

  if (step === 'review') {
    return (
      <Sheet
        open={open}
        onClose={onClose}
        wide
        title="Check before importing"
        description={`${fileName}: ${counts.total} transactions found${skipped ? `, ${skipped} rows skipped (balances, totals, blank lines)` : ''}.`}
        footer={
          <div className="flex items-center gap-2">
            <Button variant="ghost" icon={ArrowLeft} onClick={() => setStep('pick')}>
              Back
            </Button>
            <div className="hidden flex-1 text-right text-[13px] text-muted sm:block">
              <span className="num">−{money(counts.out, { whole: true })}</span> spent, <span className="num text-leaf">+{money(counts.in, { whole: true })}</span> received
            </div>
            <Button onClick={doImport} disabled={!counts.included} className="flex-1 sm:flex-none">
              Import {counts.included} transaction{counts.included === 1 ? '' : 's'}
            </Button>
          </div>
        }
      >
        <div className="space-y-4 pt-1">
          {counts.dupes > 0 && (
            <p className="rounded-xl bg-sunken px-3.5 py-2.5 text-[13px] text-ink">
              {counts.dupes} look{counts.dupes === 1 ? 's' : ''} like {counts.dupes === 1 ? 'a transaction' : 'transactions'} you already have, so {counts.dupes === 1 ? 'it is' : 'they are'} unticked. Tick any you still want.
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              size="sm"
              label="Show"
              value={filter}
              onChange={setFilter}
              options={[
                { value: 'new', label: `New ${counts.total - counts.dupes}` },
                { value: 'dupes', label: `Already added ${counts.dupes}` },
                { value: 'all', label: `All ${counts.total}` }
              ]}
              className="w-full sm:w-auto"
            />
            {shown.length > 0 && (
              <label className="flex items-center gap-2 text-sm font-bold">
                <input type="checkbox" checked={allShownIncluded} onChange={toggleAllShown} className="h-4 w-4 accent-[rgb(var(--brand))]" />
                Select all shown
              </label>
            )}
          </div>

          <ul className="divide-y divide-line rounded-2xl border border-line">
            {shown.map((r) => (
              <li key={r.key} className={cx('flex items-start gap-3 px-3 py-3', !r.include && 'opacity-55')}>
                <input
                  type="checkbox"
                  checked={r.include}
                  onChange={(e) => setRow(r.key, { include: e.target.checked })}
                  aria-label={`Import ${r.description}, ${money(r.amount)}`}
                  className="mt-1 h-4 w-4 shrink-0 accent-[rgb(var(--brand))]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-bold" title={r.rawDescription}>
                      {r.description}
                    </span>
                    <span className={cx('num shrink-0 font-bold', r.type === 'income' ? 'text-leaf' : 'text-ink')}>
                      {r.type === 'income' ? '+' : '−'}
                      {money(r.amount)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <span className="text-[13px] text-muted">{shortDate(r.date)}</span>
                    <SelectInput
                      value={r.category}
                      onChange={(e) => setRow(r.key, { category: e.target.value })}
                      aria-label={`Category for ${r.description}`}
                      className="!h-8 !w-auto !rounded-lg !py-0 !pl-2.5 !text-[13px] font-semibold"
                    >
                      {categoriesFor(r.type).map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </SelectInput>
                    <button
                      type="button"
                      onClick={() => setRow(r.key, { type: r.type === 'income' ? 'expense' : 'income', category: 'Other' })}
                      className="text-[12px] font-bold text-muted underline-offset-2 hover:text-ink hover:underline"
                    >
                      {r.type === 'income' ? 'Money in' : 'Money out'}
                    </button>
                    {r.duplicate && <span className="text-[12px] font-bold text-amber">Already imported</span>}
                    {r.possibleDuplicate && <span className="text-[12px] font-bold text-amber">Same amount added by hand that day</span>}
                  </div>
                </div>
              </li>
            ))}
            {!shown.length && <li className="px-4 py-6 text-center text-sm text-muted">Nothing here.</li>}
          </ul>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Import bank statement"
      description="Adds a whole month of spending in one go. Your file stays on this device; only the transactions you choose are saved."
    >
      <div className="space-y-5 pt-2">
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragging(false)
            handleFile(e.dataTransfer.files?.[0])
          }}
          className={cx(
            'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-5 py-8 text-center transition-colors',
            dragging ? 'border-brand bg-brand/5' : 'border-line hover:border-faint hover:bg-sunken/40 focus-within:border-brand'
          )}
        >
          {loading ? <Loader2 size={28} className="animate-spin text-muted" aria-hidden="true" /> : <FileSpreadsheet size={28} className="text-muted" aria-hidden="true" />}
          <span className="font-extrabold">{loading ? `Reading ${fileName}` : 'Choose a statement file'}</span>
          <span className="text-sm text-muted">Excel (.xls, .xlsx) or CSV from your bank or card</span>
          <span className="mt-1 inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-paper">
            <Upload size={16} aria-hidden="true" /> Browse files
          </span>
          <input ref={inputRef} type="file" accept={ACCEPTED_STATEMENT_TYPES} className="sr-only" onChange={(e) => handleFile(e.target.files?.[0])} />
        </label>

        {error && (
          <p role="alert" className="rounded-xl bg-brick/10 px-3.5 py-2.5 text-sm font-semibold text-brick">
            {error}
          </p>
        )}

        <Field label="Account name" optional hint="Shown on imported transactions, e.g. HDFC Savings or Amazon Pay card." htmlFor="import-account">
          <TextInput id="import-account" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="HDFC Savings" maxLength={40} />
        </Field>

        <details className="group rounded-2xl border border-line">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-bold">
            Where do I get the statement?
            <ChevronDown size={18} className="text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <dl className="space-y-3 border-t border-line px-4 py-3 text-sm">
            {BANK_TIPS.map(([bank, tip]) => (
              <div key={bank}>
                <dt className="font-bold">{bank}</dt>
                <dd className="text-muted">{tip}</dd>
              </div>
            ))}
            <p className="text-[13px] text-muted">Importing the same statement twice is safe: transactions already imported are recognised and skipped.</p>
          </dl>
        </details>
      </div>
    </Sheet>
  )
}
