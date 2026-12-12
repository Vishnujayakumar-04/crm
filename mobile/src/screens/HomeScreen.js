import React, { useMemo } from 'react'
import { View, Text, Pressable } from 'react-native'
import { ArrowUpRight, ArrowDownLeft, Upload, Pencil, ReceiptIndianRupee, ChevronRight, CalendarClock, Target } from 'lucide-react-native'
import { useTheme } from '../ui/theme'
import MoneyStrip from '../ui/MoneyStrip'
import { Txt, Card, Section, EmptyState, Progress, CategoryIcon, Button, NUM } from '../ui/kit'
import { money, percent, shortDate } from '../ui/format'
import { mergeTransactions, groupByDay, DayGroups } from '../ui/TransactionList'
import { categoryMeta } from '../ui/categories'
import { monthLabel, monthKey } from '../utils/portfolioSync'
import { getDaysRemaining } from '../utils/data'

export default function HomeScreen({ data, plan, summary, openSheet, go }) {
  const { c } = useTheme()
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
  const openEdit = (t) => openSheet({ type: 'transaction', kind: t.kind, record: t })

  return (
    <View>
      <MonthHero plan={plan} monthName={monthName} openSheet={openSheet} />

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <QuickAction icon={ArrowUpRight} label="Add expense" onPress={() => openSheet({ type: 'transaction', kind: 'expense' })} />
        <QuickAction icon={ArrowDownLeft} label="Add income" onPress={() => openSheet({ type: 'transaction', kind: 'income' })} />
        <QuickAction icon={Upload} label="Import statement" onPress={() => openSheet({ type: 'import' })} />
      </View>

      <CategoryBudgets plan={plan} openSheet={openSheet} />

      <Section title="Recent" action={hasAnyTransactions ? { label: 'See all', onPress: () => go('money') } : null}>
        {hasAnyTransactions ? (
          <DayGroups groups={recent} onSelect={openEdit} today={today} />
        ) : (
          <Card padded={false}>
            <EmptyState
              icon={ReceiptIndianRupee}
              title="No transactions yet"
              body="Add what you spend with the + button, or import your bank statement to fill in the month at once."
              action={<Button small variant="secondary" icon={Upload} label="Import a bank statement" onPress={() => openSheet({ type: 'import' })} />}
            />
          </Card>
        )}
      </Section>

      <Pressable role="button" aria-label="Net worth, open Wealth" onPress={() => go('wealth')} style={{ marginTop: 28 }}>
        {({ pressed }) => (
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? c.sunken : c.surface }}>
            <View style={{ flex: 1 }}>
              <Txt v="label" color="muted">Net worth</Txt>
              <Txt v="title" num style={{ marginTop: 2 }}>{money(summary.netWorth, { whole: true })}</Txt>
              <Txt v="small" color="muted" style={{ marginTop: 2 }}>
                {summary.invested > 0 ? (
                  <>
                    Investments{' '}
                    <Text style={[{ fontWeight: '800', color: summary.gain >= 0 ? c.leaf : c.brick }, NUM]}>
                      {money(summary.gain, { whole: true, sign: true })} ({percent(summary.gainPercent)})
                    </Text>
                  </>
                ) : (
                  'Add investments and savings to track your net worth'
                )}
              </Txt>
            </View>
            <ChevronRight size={20} color={c.faint} />
          </Card>
        )}
      </Pressable>

      {maturing.length > 0 && (
        <Section title="Maturing soon">
          <Card padded={false}>
            {maturing.slice(0, 3).map((s, i) => (
              <Pressable
                key={s.id}
                role="button"
                onPress={() => openSheet({ type: 'saving', record: s })}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  backgroundColor: pressed ? c.sunken : 'transparent',
                  borderTopWidth: i ? 1 : 0,
                  borderTopColor: c.line
                })}
              >
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}>
                  <CalendarClock size={18} color={c.muted} />
                </View>
                <View style={{ flex: 1 }}>
                  <Txt v="strong" numberOfLines={1}>{s.name}</Txt>
                  <Txt v="small" color="muted">
                    {shortDate(s.maturity)}, {s.days === 0 ? 'today' : `in ${s.days} day${s.days === 1 ? '' : 's'}`}
                  </Txt>
                </View>
                <Txt v="strong" num style={{ fontWeight: '800' }}>{money(s.amount, { whole: true })}</Txt>
              </Pressable>
            ))}
          </Card>
        </Section>
      )}
    </View>
  )
}

function MonthHero({ plan, monthName, openSheet }) {
  const { c } = useTheme()
  const editBudget = () => openSheet({ type: 'budget', month: plan.month })

  if (!plan.hasBudget && plan.earned <= 0) {
    return (
      <Card style={{ padding: 20 }}>
        <Txt v="label" color="muted">{monthName}</Txt>
        <Txt v="title" role="heading" style={{ marginTop: 4 }}>How much do you have to spend this month?</Txt>
        <Txt v="body" color="muted" style={{ marginTop: 8 }}>
          Set an amount, for example ₹10,000, and every expense you add or import is taken from it. You will always see what is left and how much you can spend per day.
        </Txt>
        <View style={{ gap: 10, marginTop: 18 }}>
          <Button icon={Target} label={`Set ${monthName} budget`} onPress={editBudget} />
          <Button variant="secondary" icon={ArrowDownLeft} label="Add income instead" onPress={() => openSheet({ type: 'transaction', kind: 'income' })} />
        </View>
        {plan.spent > 0 && (
          <Txt v="small" color="muted" style={{ marginTop: 14 }}>
            Spent so far: <Text style={[{ fontWeight: '800', color: c.ink }, NUM]}>{money(plan.spent)}</Text>
          </Txt>
        )}
      </Card>
    )
  }

  const over = plan.left < 0
  const sourceLabel = plan.hasBudget ? `${monthName} budget` : `${monthName} income`
  return (
    <Card style={{ padding: 20 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Txt v="label" color="muted">
            {sourceLabel} <Text style={[{ color: c.ink }, NUM]}>{money(plan.available, { whole: true })}</Text>
          </Txt>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8, marginTop: 6 }}>
            <Txt v="hero" num color={over ? 'brick' : 'ink'} testID="month-left">
              {money(Math.abs(plan.left), { whole: true })}
            </Txt>
            <Txt v="h2" color="muted">{over ? 'over budget' : 'left'}</Txt>
          </View>
        </View>
        <Pressable role="button" onPress={editBudget} hitSlop={8} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 6, borderRadius: 10, backgroundColor: pressed ? c.sunken : 'transparent' })}>
          <Pencil size={15} color={c.muted} />
          <Txt v="label" color="muted">{plan.hasBudget ? 'Edit' : 'Set budget'}</Txt>
        </Pressable>
      </View>

      <View style={{ marginTop: 20 }}>
        <MoneyStrip plan={plan} />
      </View>
      <PaceNote plan={plan} />

      <View style={{ flexDirection: 'row', gap: 10, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}>
        <Stat label="Spent" value={money(plan.spent, { whole: true })} />
        <Stat
          label="Per day"
          value={plan.daysLeft > 0 && plan.left > 0 ? money(plan.perDay, { whole: true }) : '₹0'}
          hint={plan.daysLeft > 0 ? `for ${plan.daysLeft} day${plan.daysLeft === 1 ? '' : 's'}` : null}
        />
        <Stat label={plan.hasBudget ? 'Income' : 'Used'} value={plan.hasBudget ? money(plan.earned, { whole: true }) : `${Math.round(plan.usedRatio * 100)}%`} />
      </View>
      {plan.budget?.inherited && (
        <Txt v="small" color="muted" style={{ marginTop: 12 }}>
          Carried over from {monthLabel(plan.budget.month, { month: 'long' })}. Edit it to set a different amount for this month.
        </Txt>
      )}
    </Card>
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
    <Txt v="small" color={diff > 0 ? 'amber' : 'muted'} style={{ marginTop: 12, fontWeight: '700' }}>
      {diff > 0
        ? `${money(diff, { whole: true })} ahead of an even pace for today. Keep to ${money(plan.perDay, { whole: true })} a day to stay within budget.`
        : `${money(-diff, { whole: true })} under an even pace for today. You are on track.`}
    </Txt>
  )
}

function Stat({ label, value, hint }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }}>
      <Txt v="small" color="muted" style={{ fontWeight: '600' }}>{label}</Txt>
      <Txt v="h3" num numberOfLines={1} style={{ fontSize: 17 }}>{value}</Txt>
      {hint ? <Txt v="tiny" color="faint">{hint}</Txt> : null}
    </View>
  )
}

function QuickAction({ icon: Icon, label, onPress }) {
  const { c } = useTheme()
  return (
    <Pressable role="button" onPress={onPress} style={{ flex: 1 }}>
      {({ pressed }) => (
        <Card style={{ padding: 14, gap: 12, minHeight: 104, backgroundColor: pressed ? c.sunken : c.surface }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center' }}>
            <Icon size={18} color={c.ink} strokeWidth={2.2} />
          </View>
          <Txt v="label" style={{ fontSize: 14 }}>{label}</Txt>
        </Card>
      )}
    </Pressable>
  )
}

function CategoryBudgets({ plan, openSheet }) {
  const { c } = useTheme()
  const rows = plan.categories.filter((x) => x.spent > 0 || x.limit > 0).slice(0, 6)
  if (!rows.length) return null
  const hasLimits = rows.some((x) => x.limit > 0)
  return (
    <Section title="Where it went" action={{ label: hasLimits ? 'Edit limits' : 'Set limits', onPress: () => openSheet({ type: 'budget', month: plan.month }) }}>
      <Card padded={false}>
        {rows.map((x, i) => {
          const tone = x.limit > 0 ? (x.over ? 'over' : x.spent / x.limit > 0.85 ? 'warn' : null) : null
          return (
            <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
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
                {x.over ? <Txt v="tiny" color="brick">{money(x.spent - x.limit, { whole: true })} over the limit</Txt> : null}
              </View>
            </View>
          )
        })}
      </Card>
    </Section>
  )
}
