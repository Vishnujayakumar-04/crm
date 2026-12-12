import React, { useEffect, useMemo, useState } from 'react'
import { View, Text, Pressable, ScrollView, ActivityIndicator } from 'react-native'
import { FileSpreadsheet, Upload, ChevronDown, ChevronUp, ArrowLeft, Check } from 'lucide-react-native'
import { useTheme, tint, radius } from '../ui/theme'
import { Sheet, Button, Field, Input, Segmented, Chip, Txt, NUM } from '../ui/kit'
import { categoriesFor } from '../ui/categories'
import { money, shortDate } from '../ui/format'
import { readStatementFile, parseStatementRows, toRecords } from '../utils/statementImport'
import { newId } from '../utils/portfolioSync'
import { pickFile } from '../utils/files'

const BANK_TIPS = [
  ['SBI', 'YONO or onlinesbi.sbi: Account statement, pick the dates, download as Excel.'],
  ['HDFC Bank', 'NetBanking: Accounts, Account statement, choose the period, download as XLS or Delimited.'],
  ['ICICI Bank', 'iMobile or NetBanking: Accounts, Statement, download as XLS.'],
  ['Axis Bank', 'Internet banking: Accounts, Statement, download as Excel or CSV.'],
  ['Kotak', 'Net banking: Account statement, download as CSV or Excel.'],
  ['Credit cards', 'Most card portals offer CSV or Excel under Statements. PDF statements cannot be read; use Excel or CSV.']
]

const FILE_TYPES = [
  'text/csv',
  'text/comma-separated-values',
  'text/plain',
  'text/tab-separated-values',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/octet-stream',
  'application/pdf',
  'text/html'
]

export default function ImportSheet({ open, data, onClose, onImport }) {
  const { c } = useTheme()
  const [step, setStep] = useState('pick')
  const [account, setAccount] = useState('')
  const [fileName, setFileName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [rows, setRows] = useState([])
  const [skipped, setSkipped] = useState(0)
  const [filter, setFilter] = useState('new')
  const [showTips, setShowTips] = useState(false)
  const [editingCat, setEditingCat] = useState(null)

  useEffect(() => {
    if (!open) return
    setStep('pick')
    setError('')
    setRows([])
    setEditingCat(null)
  }, [open])

  async function chooseFile() {
    setError('')
    let file
    try {
      file = await pickFile(FILE_TYPES)
    } catch (err) {
      setError(err?.message || 'Could not open the file picker.')
      return
    }
    if (!file) return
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
    onImport(toRecords(rows, { account: account.trim(), newId }))
    onClose()
  }

  if (step === 'review') {
    return (
      <Sheet
        visible={open}
        onClose={onClose}
        title="Check before importing"
        subtitle={`${fileName}: ${counts.total} transactions found${skipped ? `, ${skipped} rows skipped (balances, totals, blank lines)` : ''}.`}
        footer={
          <>
            <Button variant="ghost" icon={ArrowLeft} label="Back" onPress={() => setStep('pick')} />
            <Button block disabled={!counts.included} label={`Import ${counts.included} transaction${counts.included === 1 ? '' : 's'}`} onPress={doImport} />
          </>
        }
      >
        <View style={{ gap: 12, marginTop: 14 }}>
          <Txt v="small" color="muted" num>
            <Text style={{ color: c.ink, fontWeight: '800' }}>−{money(counts.out, { whole: true })}</Text> spent,{' '}
            <Text style={{ color: c.leaf, fontWeight: '800' }}>+{money(counts.in, { whole: true })}</Text> received in the ticked rows
          </Txt>
          {counts.dupes > 0 && (
            <View style={{ backgroundColor: c.sunken, borderRadius: radius.md, padding: 12 }}>
              <Txt v="small">
                {counts.dupes} look{counts.dupes === 1 ? 's' : ''} like {counts.dupes === 1 ? 'a transaction' : 'transactions'} you already have, so {counts.dupes === 1 ? 'it is' : 'they are'} unticked. Tick any you still want.
              </Txt>
            </View>
          )}
          <Segmented
            label="Show"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'new', label: `New ${counts.total - counts.dupes}` },
              { value: 'dupes', label: `Already added ${counts.dupes}` },
              { value: 'all', label: `All ${counts.total}` }
            ]}
          />
          {shown.length > 0 && <CheckRow checked={allShownIncluded} onPress={toggleAllShown} label="Select all shown" />}

          <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, overflow: 'hidden' }}>
            {shown.map((r, i) => (
              <View key={r.key} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingHorizontal: 12, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line, opacity: r.include ? 1 : 0.55 }}>
                <CheckBox checked={r.include} onPress={() => setRow(r.key, { include: !r.include })} label={`Import ${r.description}, ${money(r.amount)}`} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10 }}>
                    <Txt v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{r.description}</Txt>
                    <Txt v="strong" num color={r.type === 'income' ? 'leaf' : 'ink'} style={{ fontWeight: '800' }}>
                      {r.type === 'income' ? '+' : '−'}
                      {money(r.amount)}
                    </Txt>
                  </View>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginTop: 6 }}>
                    <Txt v="small" color="muted">{shortDate(r.date)}</Txt>
                    <Pressable
                      role="button"
                      aria-label={`Category for ${r.description}: ${r.category}`}
                      onPress={() => setEditingCat(editingCat === r.key ? null : r.key)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill, borderWidth: 1, borderColor: c.line }}
                    >
                      <Text style={{ fontSize: 13, fontWeight: '700', color: c.ink }}>{r.category}</Text>
                      {editingCat === r.key ? <ChevronUp size={14} color={c.muted} /> : <ChevronDown size={14} color={c.muted} />}
                    </Pressable>
                    <Pressable role="button" hitSlop={6} onPress={() => setRow(r.key, { type: r.type === 'income' ? 'expense' : 'income', category: 'Other' })}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: c.muted, textDecorationLine: 'underline' }}>{r.type === 'income' ? 'Money in' : 'Money out'}</Text>
                    </Pressable>
                    {r.duplicate ? <Txt v="tiny" color="amber">Already imported</Txt> : null}
                    {r.possibleDuplicate ? <Txt v="tiny" color="amber">Same amount added by hand that day</Txt> : null}
                  </View>
                  {editingCat === r.key && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label={`Category for ${r.description}`} contentContainerStyle={{ gap: 6, paddingTop: 8 }}>
                      {categoriesFor(r.type).map((name) => (
                        <Chip
                          key={name}
                          label={name}
                          selected={r.category === name}
                          onPress={() => {
                            setRow(r.key, { category: name })
                            setEditingCat(null)
                          }}
                        />
                      ))}
                    </ScrollView>
                  )}
                </View>
              </View>
            ))}
            {!shown.length && (
              <Txt v="small" color="muted" style={{ textAlign: 'center', paddingVertical: 20 }}>
                Nothing here.
              </Txt>
            )}
          </View>
        </View>
      </Sheet>
    )
  }

  return (
    <Sheet
      visible={open}
      onClose={onClose}
      title="Import bank statement"
      subtitle="Adds a whole month of spending in one go. Your file stays on this phone; only the transactions you choose are saved."
    >
      <Pressable
        role="button"
        aria-label="Choose a statement file"
        onPress={chooseFile}
        disabled={loading}
        style={({ pressed }) => ({
          marginTop: 16,
          alignItems: 'center',
          gap: 8,
          paddingVertical: 28,
          paddingHorizontal: 20,
          borderRadius: radius.lg,
          borderWidth: 2,
          borderStyle: 'dashed',
          borderColor: pressed ? c.brand : c.line,
          backgroundColor: pressed ? tint(c.brand, 0.05) : 'transparent'
        })}
      >
        {loading ? <ActivityIndicator color={c.muted} /> : <FileSpreadsheet size={28} color={c.muted} />}
        <Txt v="strong" style={{ fontWeight: '800' }}>{loading ? `Reading ${fileName}` : 'Choose a statement file'}</Txt>
        <Txt v="small" color="muted" style={{ textAlign: 'center' }}>Excel (.xls, .xlsx) or CSV from your bank or card</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4, backgroundColor: c.ink, borderRadius: radius.md, paddingHorizontal: 16, paddingVertical: 10 }}>
          <Upload size={16} color={c.paper} />
          <Text style={{ color: c.paper, fontSize: 14, fontWeight: '800' }}>Browse files</Text>
        </View>
      </Pressable>

      {error ? (
        <View role="alert" style={{ marginTop: 14, backgroundColor: tint(c.brick, 0.1), borderRadius: radius.md, padding: 12 }}>
          <Txt v="small" color="brick" style={{ fontWeight: '700' }}>{error}</Txt>
        </View>
      ) : null}

      <Field label="Account name" optional hint="Shown on imported transactions, e.g. HDFC Savings or Amazon Pay card.">
        <Input label="Account name" value={account} onChangeText={setAccount} placeholder="HDFC Savings" maxLength={40} />
      </Field>

      <View style={{ marginTop: 18, borderWidth: 1, borderColor: c.line, borderRadius: radius.lg }}>
        <Pressable role="button" aria-expanded={showTips} onPress={() => setShowTips((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 14 }}>
          <Txt v="label" style={{ fontSize: 14 }}>Where do I get the statement?</Txt>
          {showTips ? <ChevronUp size={18} color={c.muted} /> : <ChevronDown size={18} color={c.muted} />}
        </Pressable>
        {showTips && (
          <View style={{ borderTopWidth: 1, borderTopColor: c.line, paddingHorizontal: 16, paddingVertical: 12, gap: 10 }}>
            {BANK_TIPS.map(([bank, tip]) => (
              <View key={bank}>
                <Txt v="label">{bank}</Txt>
                <Txt v="small" color="muted">{tip}</Txt>
              </View>
            ))}
            <Txt v="small" color="muted">Importing the same statement twice is safe: transactions already imported are recognised and skipped.</Txt>
          </View>
        )}
      </View>
    </Sheet>
  )
}

function Box({ checked }) {
  const { c } = useTheme()
  return (
    <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: checked ? c.brand : c.faint, backgroundColor: checked ? c.brand : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
      {checked ? <Check size={14} color="#FFFFFF" strokeWidth={3} /> : null}
    </View>
  )
}

function CheckBox({ checked, onPress, label }) {
  return (
    <Pressable role="checkbox" aria-checked={checked} aria-label={label} onPress={onPress} hitSlop={8} style={{ marginTop: 1 }}>
      <Box checked={checked} />
    </Pressable>
  )
}

function CheckRow({ checked, onPress, label }) {
  return (
    <Pressable role="checkbox" aria-checked={checked} aria-label={label} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
      <Box checked={checked} />
      <Txt v="label" style={{ fontSize: 14 }}>{label}</Txt>
    </Pressable>
  )
}
