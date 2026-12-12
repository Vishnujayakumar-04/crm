import React, { useMemo, useState } from 'react'
import { View, Text, ScrollView, TextInput, Pressable, Platform } from 'react-native'
import { ChevronLeft, ChevronRight, Search, Upload, Download, ReceiptIndianRupee, Target, Pencil, X } from 'lucide-react-native'
import { useTheme, radius } from '../ui/theme'
import { Txt, Card, Section, Segmented, EmptyState, Button, IconButton, Chip, Progress, CategoryIcon, useUI, NUM } from '../ui/kit'
import { mergeTransactions, groupByDay, DayGroups } from '../ui/TransactionList'
import MoneyStrip from '../ui/MoneyStrip'
import { categoryMeta } from '../ui/categories'
import { money } from '../ui/format'
import { computeMonthPlan, monthKey, monthLabel, shiftMonth } from '../utils/portfolioSync'
import { shareTextFile } from '../utils/files'

export default function MoneyScreen({ data, month, setMonth, openSheet }) {
  const { c } = useTheme()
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

  async function exportCsv() {
    if (!all.length) return
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = [['Date', 'Type', 'Category', 'Description', 'Amount', 'Payment method', 'Notes'].map(esc).join(',')]
    for (const t of [...all].reverse()) {
      lines.push([t.date, t.kind === 'income' ? 'Income' : 'Expense', t.category, t.description, t.amount, t.paymentMethod || '', t.notes || ''].map(esc).join(','))
    }
    try {
      await shareTextFile(`transactions-${month}.csv`, '﻿' + lines.join('\r\n'), 'text/csv')
      toast(`Exported ${all.length} transactions for ${label}`)
    } catch (err) {
      toast(err?.message || 'Could not export the file.', 'error')
    }
  }

  return (
    <View>
      {/* Month switcher */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
          <IconButton icon={ChevronLeft} label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
          <Txt v="h2" role="heading" style={{ minWidth: 128, textAlign: 'center', fontSize: 20 }}>{label}</Txt>
          <IconButton icon={ChevronRight} label="Next month" onPress={() => setMonth(shiftMonth(month, 1))} />
        </View>
        {month !== current ? <Button small variant="quiet" label="This month" onPress={() => setMonth(current)} /> : null}
      </View>

      <Card padded={false} style={{ flexDirection: 'row', marginTop: 14 }}>
        <Total label="Spent" value={money(plan.spent, { whole: true })} />
        <Total label="Income" value={money(plan.earned, { whole: true })} color={plan.earned > 0 ? c.leaf : undefined} divider />
        <Total
          label={plan.hasBudget ? 'Left of budget' : 'Left of income'}
          value={plan.available > 0 ? money(plan.left, { whole: true }) : '—'}
          color={plan.left < 0 ? c.brick : undefined}
          divider
        />
      </Card>

      <Segmented
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: 'transactions', label: 'Transactions' },
          { value: 'budget', label: 'Budget' }
        ]}
        style={{ marginTop: 16 }}
      />

      {view === 'transactions' ? (
        <View style={{ marginTop: 16, gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, paddingHorizontal: 12 }}>
            <Search size={17} color={c.faint} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search description, category, amount"
              placeholderTextColor={c.faint}
              aria-label="Search transactions"
              returnKeyType="search"
              style={[{ flex: 1, minHeight: 46, paddingHorizontal: 10, color: c.ink, fontSize: 15, fontWeight: '600' }, Platform.OS === 'web' && { outlineStyle: 'none' }]}
            />
            {query ? <IconButton icon={X} label="Clear search" size={32} onPress={() => setQuery('')} /> : null}
          </View>

          <Segmented
            label="Type"
            value={kind}
            onChange={setKind}
            options={[
              { value: 'all', label: 'All' },
              { value: 'expense', label: 'Spent' },
              { value: 'income', label: 'Income' }
            ]}
          />

          {categoriesHere.length > 1 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} role="radiogroup" aria-label="Category" contentContainerStyle={{ gap: 8 }}>
              <Chip label="All categories" selected={!category} onPress={() => setCategory('')} />
              {categoriesHere.map((name) => (
                <Chip key={name} label={name} selected={category === name} onPress={() => setCategory(category === name ? '' : name)} />
              ))}
            </ScrollView>
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 10 }}>
              <Txt v="small" color="muted">
                {filtered.length} transaction{filtered.length === 1 ? '' : 's'}
              </Txt>
              {filtering ? (
                <Pressable
                  role="button"
                  hitSlop={8}
                  onPress={() => {
                    setKind('all')
                    setCategory('')
                    setQuery('')
                  }}
                >
                  <Txt v="label">Clear filters</Txt>
                </Pressable>
              ) : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Button small variant="secondary" icon={Upload} label="Import" onPress={() => openSheet({ type: 'import' })} />
              <Button small variant="secondary" icon={Download} label="CSV" accessibilityLabel="Export this month as CSV" disabled={!all.length} onPress={exportCsv} />
            </View>
          </View>

          {groups.length ? (
            <DayGroups groups={groups} onSelect={(t) => openSheet({ type: 'transaction', kind: t.kind, record: t })} />
          ) : (
            <Card padded={false}>
              {filtering ? (
                <EmptyState icon={Search} title="Nothing matches" body="Try another word or clear the filters." />
              ) : (
                <EmptyState
                  icon={ReceiptIndianRupee}
                  title={`No transactions in ${label}`}
                  body="Add them one by one, or import the month from your bank statement."
                  action={
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                      <Button small label="Add expense" onPress={() => openSheet({ type: 'transaction', kind: 'expense', date: defaultDate(month) })} />
                      <Button small variant="secondary" icon={Upload} label="Import statement" onPress={() => openSheet({ type: 'import' })} />
                    </View>
                  }
                />
              )}
            </Card>
          )}
        </View>
      ) : (
        <BudgetView plan={plan} label={label} openSheet={openSheet} />
      )}
    </View>
  )
}

function defaultDate(month) {
  if (month === monthKey(new Date())) return undefined
  return `${month}-01`
}

function Total({ label, value, color, divider }) {
  const { c } = useTheme()
  return (
    <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 12, paddingVertical: 14, borderLeftWidth: divider ? 1 : 0, borderLeftColor: c.line }}>
      <Txt v="small" color="muted" numberOfLines={1} style={{ fontWeight: '600' }}>{label}</Txt>
      <Txt v="h2" num numberOfLines={1} style={[{ fontSize: 17 }, color && { color }]}>{value}</Txt>
    </View>
  )
}

function BudgetView({ plan, label, openSheet }) {
  const edit = () => openSheet({ type: 'budget', month: plan.month })
  if (!plan.hasBudget) {
    return (
      <Card padded={false} style={{ marginTop: 16 }}>
        <EmptyState
          icon={Target}
          title={`No budget for ${label}`}
          body="Decide how much you can spend this month, and optionally a limit per category. Without a budget, the month's income is used."
          action={<Button label="Set budget" onPress={edit} />}
        />
      </Card>
    )
  }
  const rows = plan.categories
  const limited = rows.filter((x) => x.limit > 0)
  const unlimited = rows.filter((x) => !x.limit && x.spent > 0)
  const limitsTotal = limited.reduce((s, x) => s + x.limit, 0)

  return (
    <View style={{ marginTop: 16 }}>
      <Card style={{ padding: 20 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Txt v="label" color="muted">Budget</Txt>
            <Txt v="title" num>{money(plan.available, { whole: true })}</Txt>
            {plan.budget?.inherited ? <Txt v="small" color="muted">Carried over from {monthLabel(plan.budget.month, { month: 'long' })}</Txt> : null}
          </View>
          <Button small variant="secondary" icon={Pencil} label="Edit" accessibilityLabel="Edit budget" onPress={edit} />
        </View>
        <View style={{ marginTop: 18 }}>
          <MoneyStrip plan={plan} />
        </View>
        {limited.length > 0 && (
          <Txt v="small" color="muted" style={{ marginTop: 14 }}>
            Category limits add up to {money(limitsTotal, { whole: true })}
            {limitsTotal <= plan.available
              ? `, leaving ${money(plan.available - limitsTotal, { whole: true })} for everything else.`
              : `, ${money(limitsTotal - plan.available, { whole: true })} more than the budget.`}
          </Txt>
        )}
      </Card>

      <Section title="Category limits" action={{ label: limited.length ? 'Edit limits' : 'Add limits', onPress: edit }}>
        {limited.length ? (
          <Card padded={false}>
            {limited.map((x, i) => (
              <CategoryRow key={x.name} x={x} first={i === 0} />
            ))}
          </Card>
        ) : (
          <Card>
            <Txt v="small" color="muted">No category limits yet. Add one for categories that tend to run away, like Food or Shopping.</Txt>
          </Card>
        )}
      </Section>

      {unlimited.length > 0 && (
        <Section title="Other spending">
          <Card padded={false}>
            {unlimited.map((x, i) => (
              <CategoryRow key={x.name} x={x} first={i === 0} />
            ))}
          </Card>
        </Section>
      )}
      {plan.transfers > 0 && (
        <Txt v="small" color="muted" style={{ marginTop: 14 }}>
          {money(plan.transfers, { whole: true })} of transfers between your own accounts is not counted as spending.
        </Txt>
      )}
    </View>
  )
}

function CategoryRow({ x, first }) {
  const { c } = useTheme()
  const tone = x.limit > 0 ? (x.over ? 'over' : x.spent / x.limit > 0.85 ? 'warn' : null) : null
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: c.line }}>
      <CategoryIcon name={x.name} size={36} />
      <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <Txt v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{x.name}</Txt>
          <Text style={[{ fontSize: 14, color: c.muted }, NUM]}>
            <Text style={{ fontWeight: '800', color: x.over ? c.brick : c.ink }}>{money(x.spent, { whole: true })}</Text>
            {x.limit > 0 ? ` of ${money(x.limit, { whole: true })}` : ''}
          </Text>
        </View>
        <Progress value={x.limit > 0 ? x.spent : x.share} max={x.limit > 0 ? x.limit : 1} color={categoryMeta(x.name).color} tone={tone} label={`${x.name} spending`} />
        {x.limit > 0 ? (
          <Txt v="tiny" color={x.over ? 'brick' : 'muted'}>
            {x.over ? `${money(x.spent - x.limit, { whole: true })} over` : `${money(x.limit - x.spent, { whole: true })} left`}
          </Txt>
        ) : null}
      </View>
    </View>
  )
}
