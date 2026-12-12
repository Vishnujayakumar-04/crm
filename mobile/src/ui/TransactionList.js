import React from 'react'
import { View, Text, Pressable } from 'react-native'
import { FileSpreadsheet } from 'lucide-react-native'
import { useTheme } from './theme'
import { CategoryIcon, Amount, Card, NUM } from './kit'
import { dayLabel, money } from './format'

/** Expenses + income as one list, newest first. */
export function mergeTransactions(expenses = [], income = []) {
  return [...expenses.map((r) => ({ ...r, kind: 'expense' })), ...income.map((r) => ({ ...r, kind: 'income' }))].sort((a, b) =>
    a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)
  )
}

/** Groups a newest-first list by day; day totals leave out transfers between your own accounts. */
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

export function TransactionRow({ t, onPress, last }) {
  const { c } = useTheme()
  const title = t.description || t.category
  const sub = [t.description ? t.category : null, t.kind === 'expense' ? t.paymentMethod : null].filter(Boolean).join(', ')
  return (
    <Pressable
      role="button"
      aria-label={`${title}, ${t.kind === 'income' ? 'plus' : 'minus'} ${money(t.amount)}`}
      onPress={() => onPress?.(t)}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: pressed ? c.sunken : 'transparent',
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.line
      })}
    >
      <CategoryIcon name={t.category} kind={t.kind} size={38} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '700', color: c.ink }}>
          {title}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
          <Text numberOfLines={1} style={{ fontSize: 13, color: c.muted, flexShrink: 1 }}>
            {sub}
          </Text>
          {t.source === 'import' ? <FileSpreadsheet size={12} color={c.faint} aria-label="Imported" /> : null}
        </View>
      </View>
      <Amount value={t.amount} kind={t.kind} muted={t.category === 'Transfers'} />
    </Pressable>
  )
}

export function DayGroups({ groups, onSelect, today = new Date() }) {
  const { c } = useTheme()
  return (
    <View style={{ gap: 14 }}>
      {groups.map((g) => (
        <Card key={g.date} padded={false} style={{ overflow: 'hidden' }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
            <Text role="heading" style={{ fontSize: 13, fontWeight: '800', color: c.muted }}>
              {dayLabel(g.date, today)}
            </Text>
            <Text style={[{ fontSize: 13, fontWeight: '700', color: c.muted }, NUM]}>
              {g.out > 0 ? `−${money(g.out)}` : ''}
              {g.out > 0 && g.in > 0 ? '  /  ' : ''}
              {g.in > 0 ? <Text style={{ color: c.leaf }}>+{money(g.in)}</Text> : null}
            </Text>
          </View>
          {g.items.map((t, i) => (
            <TransactionRow key={`${t.kind}-${t.id}`} t={t} onPress={onSelect} last={i === g.items.length - 1} />
          ))}
        </Card>
      ))}
    </View>
  )
}
