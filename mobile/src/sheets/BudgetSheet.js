import React, { useEffect, useMemo, useState } from 'react'
import { View } from 'react-native'
import { Trash2 } from 'lucide-react-native'
import { useTheme, radius } from '../ui/theme'
import { Sheet, MoneyInput, Field, Chip, Button, CategoryIcon, Txt, LinkButton, useUI } from '../ui/kit'
import { money, parseMoneyInput } from '../ui/format'
import { EXPENSE_CATEGORIES, computeMonthPlan, getMonthBudget, monthLabel, shiftMonth } from '../utils/portfolioSync'

const LIMIT_CATEGORIES = EXPENSE_CATEGORIES.filter((x) => x !== 'Transfers')

export default function BudgetSheet({ open, month, data, onClose, onSave, onRemove }) {
  const { c } = useTheme()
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
    setAmount(existing?.amount ? String(existing.amount) : '')
    const l = {}
    for (const [k, v] of Object.entries(existing?.categoryLimits || {})) l[k] = String(v)
    setLimits(l)
    setShowAll(false)
    setError('')
  }, [open, month])

  const spentBy = useMemo(() => Object.fromEntries(plan.categories.map((x) => [x.name, x.spent])), [plan])
  const lastSpentBy = useMemo(() => Object.fromEntries(lastMonthPlan.categories.map((x) => [x.name, x.spent])), [lastMonthPlan])
  const ordered = useMemo(() => {
    const score = (x) => (limits[x] ? 1e12 : 0) + (spentBy[x] || 0) + (lastSpentBy[x] || 0)
    return [...LIMIT_CATEGORIES].sort((a, b) => score(b) - score(a))
  }, [spentBy, lastSpentBy, open])
  const visible = showAll ? ordered : ordered.filter((x, i) => i < 5 || limits[x])

  const value = parseMoneyInput(amount)
  const limitsTotal = Object.values(limits).reduce((s, v) => s + (parseMoneyInput(v) || 0), 0)

  const suggestions = []
  if (plan.earned > 0) suggestions.push({ label: `This month's income ${money(plan.earned, { whole: true })}`, value: plan.earned })
  if (lastMonthPlan.spent > 0) suggestions.push({ label: `Last month's spending ${money(lastMonthPlan.spent, { whole: true })}`, value: Math.round(lastMonthPlan.spent) })

  function submit() {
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
      message: "Your transactions stay. The month will use your income instead, or an earlier month's budget if there is one.",
      confirmLabel: 'Remove budget',
      danger: true
    })
    if (!ok) return
    onRemove(month)
    onClose()
  }

  return (
    <Sheet
      visible={open}
      onClose={onClose}
      title={`${label} budget`}
      subtitle="Applies to this month and carries over to later months until you change it."
      footer={
        <>
          {own ? <Button variant="danger-quiet" icon={Trash2} label="Remove" onPress={remove} /> : null}
          <Button block label="Save budget" onPress={submit} />
        </>
      }
    >
      <View style={{ marginTop: 18 }}>
        <MoneyInput
          big
          value={amount}
          onChangeText={(t) => {
            setAmount(t)
            setError('')
          }}
          label="Budget amount"
          invalid={Boolean(error)}
          autoFocus
        />
        {error ? (
          <Txt v="small" color="brick" role="alert" style={{ textAlign: 'center', marginTop: 8, fontWeight: '700' }}>
            {error}
          </Txt>
        ) : null}
        {suggestions.length > 0 && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 }}>
            {suggestions.map((s) => (
              <Chip
                key={s.label}
                label={s.label}
                selected={value === s.value}
                onPress={() => {
                  setAmount(String(s.value))
                  setError('')
                }}
              />
            ))}
          </View>
        )}
      </View>

      <Field
        label="Category limits"
        optional
        hint={limitsTotal > 0 ? `Limits add up to ${money(limitsTotal, { whole: true })}${value > 0 ? ` of ${money(value, { whole: true })}` : ''}.` : 'Get a warning before one category eats the whole budget.'}
      >
        <View style={{ borderWidth: 1, borderColor: c.line, borderRadius: radius.lg, overflow: 'hidden' }}>
          {visible.map((name, i) => (
            <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
              <CategoryIcon name={name} size={34} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Txt v="label" numberOfLines={1} style={{ fontSize: 14 }}>{name}</Txt>
                <Txt v="tiny" color="muted" num style={{ fontWeight: '500' }}>
                  {spentBy[name] ? `${money(spentBy[name], { whole: true })} spent` : lastSpentBy[name] ? `${money(lastSpentBy[name], { whole: true })} last month` : 'Nothing spent yet'}
                </Txt>
              </View>
              <MoneyInput
                value={limits[name] || ''}
                placeholder="No limit"
                label={`${name} limit`}
                onChangeText={(t) => setLimits((l) => ({ ...l, [name]: t }))}
                style={{ width: 120 }}
              />
            </View>
          ))}
        </View>
        {!showAll && ordered.length > visible.length ? (
          <LinkButton label={`Show all ${ordered.length} categories`} color="muted" onPress={() => setShowAll(true)} style={{ marginTop: 10 }} />
        ) : null}
      </Field>
    </Sheet>
  )
}
