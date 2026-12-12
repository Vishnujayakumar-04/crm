import React, { useMemo, useState } from 'react'
import { View, Text, Pressable } from 'react-native'
import { Plus, TrendingUp, Landmark, ChartPie } from 'lucide-react-native'
import { useTheme, tint } from '../ui/theme'
import { Txt, Card, Segmented, Button, EmptyState, NUM } from '../ui/kit'
import { ASSET_COLORS } from '../ui/categories'
import { money, percent, shortDate } from '../ui/format'
import { getDaysRemaining } from '../utils/data'

export default function WealthScreen({ data, summary, openSheet }) {
  const { c } = useTheme()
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
    <View>
      <Card style={{ padding: 20 }}>
        <Txt v="label" color="muted">Net worth</Txt>
        <Txt v="hero" num style={{ marginTop: 4 }}>{money(summary.netWorth, { whole: true })}</Txt>
        <View style={{ flexDirection: 'row', gap: 12, marginTop: 18, paddingTop: 14, borderTopWidth: 1, borderTopColor: c.line }}>
          <View style={{ flex: 1 }}>
            <Txt v="small" color="muted" style={{ fontWeight: '600' }}>Investments</Txt>
            <Txt v="h3" num style={{ fontSize: 17 }}>{money(summary.current, { whole: true })}</Txt>
            {summary.invested > 0 ? (
              <Txt v="small" num color={summary.gain >= 0 ? 'leaf' : 'brick'} style={{ fontWeight: '800' }}>
                {money(summary.gain, { whole: true, sign: true })} ({percent(summary.gainPercent)})
              </Txt>
            ) : null}
          </View>
          <View style={{ flex: 1 }}>
            <Txt v="small" color="muted" style={{ fontWeight: '600' }}>Savings and deposits</Txt>
            <Txt v="h3" num style={{ fontSize: 17 }}>{money(summary.savings, { whole: true })}</Txt>
          </View>
        </View>
        {allocation.length > 0 && <AllocationBar allocation={allocation} />}
      </Card>

      <Segmented
        label="Show"
        value={view}
        onChange={setView}
        options={[
          { value: 'investments', label: 'Investments' },
          { value: 'savings', label: 'Savings' },
          { value: 'allocation', label: 'Mix' }
        ]}
        style={{ marginTop: 16 }}
      />
      {view !== 'allocation' && !empty && (
        <View style={{ alignItems: 'flex-end', marginTop: 12 }}>
          <Button
            small
            variant="secondary"
            icon={Plus}
            label={view === 'investments' ? 'Add investment' : 'Add savings'}
            onPress={() => openSheet({ type: view === 'investments' ? 'holding' : 'saving' })}
          />
        </View>
      )}

      <View style={{ marginTop: 12 }}>
        {view === 'investments' &&
          (holdings.length ? (
            <Card padded={false}>
              {holdings.map((h, i) => (
                <Row
                  key={h.id}
                  first={i === 0}
                  onPress={() => openSheet({ type: 'holding', record: h })}
                  mark={<TypeMark type={h.type} label={h.name} />}
                  title={h.name}
                  sub={`${h.type}, ${fmtQty(h.qty)} at ${money(h.current || h.buy)}`}
                  value={money(h.value, { whole: true })}
                  note={percent(h.gainPct)}
                  noteColor={h.gain > 0 ? c.leaf : h.gain < 0 ? c.brick : c.muted}
                />
              ))}
            </Card>
          ) : (
            <Card padded={false}>
              <EmptyState
                icon={TrendingUp}
                title="No investments yet"
                body="Add shares, mutual funds, ETFs or gold with the price you bought at. Update the current price when you check, and the gain is worked out for you."
                action={<Button icon={Plus} label="Add investment" onPress={() => openSheet({ type: 'holding' })} />}
              />
            </Card>
          ))}

        {view === 'savings' &&
          (savings.length ? (
            <Card padded={false}>
              {savings.map((s, i) => {
                const days = s.maturity ? getDaysRemaining(s.maturity) : null
                return (
                  <Row
                    key={s.id}
                    first={i === 0}
                    onPress={() => openSheet({ type: 'saving', record: s })}
                    mark={<TypeMark type={s.type} label={s.name} />}
                    title={s.name}
                    sub={`${s.type}${s.interest ? `, ${s.interest}% a year` : ''}${s.maturity ? `, ${days !== null && days < 0 ? 'matured' : 'matures'} ${shortDate(s.maturity)}` : ''}`}
                    value={money(s.amount, { whole: true })}
                    note={days !== null && days >= 0 && days <= 60 ? `in ${days} day${days === 1 ? '' : 's'}` : null}
                    noteColor={c.amber}
                  />
                )
              })}
            </Card>
          ) : (
            <Card padded={false}>
              <EmptyState
                icon={Landmark}
                title="No savings or deposits yet"
                body="Add bank balances, fixed deposits, RDs and PPF. Deposits show their maturity date and estimated value."
                action={<Button icon={Plus} label="Add savings" onPress={() => openSheet({ type: 'saving' })} />}
              />
            </Card>
          ))}

        {view === 'allocation' &&
          (allocation.length ? (
            <Card padded={false} role="table" aria-label="How your net worth is split">
              <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.line }}>
                <Txt v="small" color="muted" style={{ flex: 1.4, fontWeight: '600' }}>Type</Txt>
                <Txt v="small" color="muted" style={{ flex: 1, textAlign: 'right', fontWeight: '600' }}>Amount</Txt>
                <Txt v="small" color="muted" style={{ flex: 0.7, textAlign: 'right', fontWeight: '600' }}>Share</Txt>
              </View>
              {allocation.map((a, i) => (
                <View key={a.name} role="row" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                  <View style={{ flex: 1.4, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: ASSET_COLORS[a.name] || ASSET_COLORS.Other }} />
                    <Txt v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{a.name}</Txt>
                  </View>
                  <Txt v="body" num style={{ flex: 1, textAlign: 'right', fontWeight: '600' }}>{money(a.value, { whole: true })}</Txt>
                  <Txt v="strong" num style={{ flex: 0.7, textAlign: 'right', fontWeight: '800' }}>{(a.share * 100).toFixed(1)}%</Txt>
                </View>
              ))}
            </Card>
          ) : (
            <Card padded={false}>
              <EmptyState icon={ChartPie} title="Nothing to split yet" body="Once you add investments or savings, this shows how your money is spread across them." />
            </Card>
          ))}
      </View>
    </View>
  )
}

function Row({ first, onPress, mark, title, sub, value, note, noteColor }) {
  const { c } = useTheme()
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 13, backgroundColor: pressed ? c.sunken : 'transparent', borderTopWidth: first ? 0 : 1, borderTopColor: c.line })}
    >
      {mark}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt v="strong" numberOfLines={1}>{title}</Txt>
        <Txt v="small" color="muted" num numberOfLines={1}>{sub}</Txt>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Txt v="strong" num style={{ fontWeight: '800' }}>{value}</Txt>
        {note ? <Text style={[{ fontSize: 13, fontWeight: '800', color: noteColor }, NUM]}>{note}</Text> : null}
      </View>
    </Pressable>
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
    <View aria-hidden style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: tint(color, 0.12), alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color, fontSize: 13, fontWeight: '800' }}>{letters || '•'}</Text>
    </View>
  )
}

function AllocationBar({ allocation }) {
  const { c } = useTheme()
  return (
    <View style={{ marginTop: 18 }}>
      <View role="img" aria-label={allocation.map((a) => `${a.name} ${(a.share * 100).toFixed(0)}%`).join(', ')} style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden', backgroundColor: c.sunken }}>
        {allocation.map((a, i) => (
          <View
            key={a.name}
            style={{ width: `${a.share * 100}%`, minWidth: 3, backgroundColor: ASSET_COLORS[a.name] || ASSET_COLORS.Other, borderRightWidth: i < allocation.length - 1 ? 2 : 0, borderRightColor: c.surface }}
          />
        ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 4, marginTop: 10 }}>
        {allocation.map((a) => (
          <View key={a.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: ASSET_COLORS[a.name] || ASSET_COLORS.Other }} />
            <Txt v="small" style={{ fontWeight: '700' }}>{a.name}</Txt>
            <Txt v="small" color="muted" num>{Math.round(a.share * 100)}%</Txt>
          </View>
        ))}
      </View>
    </View>
  )
}
