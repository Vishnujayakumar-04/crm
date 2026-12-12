import React, { useMemo, useState } from 'react'
import { View, Text, Pressable } from 'react-native'
import Svg, { Path, Line, Circle, Defs, LinearGradient, Stop } from 'react-native-svg'
import { ChevronLeft, ChevronRight, Camera, ChartColumn, LineChart, ChevronDown, ChevronUp } from 'lucide-react-native'
import { useTheme } from '../ui/theme'
import { Txt, Card, Section, IconButton, EmptyState, Button, CategoryIcon, Progress, NUM } from '../ui/kit'
import { categoryMeta } from '../ui/categories'
import { money, compactMoney, shortDate } from '../ui/format'
import { computeMonthPlan, monthKey, monthLabel, shiftMonth } from '../utils/portfolioSync'

/** Rounds up to 1, 2, 2.5 or 5 × 10^n so the axis reads cleanly. */
function niceMax(v) {
  if (v <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(v)))
  for (const m of [1, 2, 2.5, 5, 10]) if (m * p >= v) return m * p
  return 10 * p
}

export default function InsightsScreen({ data, summary, actions }) {
  const { c } = useTheme()
  const current = monthKey()
  const [month, setMonth] = useState(current)
  const [showTable, setShowTable] = useState(false)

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
    return [...byDay.values()]
      .sort((a, b) => (a.day < b.day ? -1 : 1))
      .map((h) => ({ day: h.day, t: new Date(`${h.day}T12:00:00`).getTime(), label: shortDate(h.day).replace(/ \d{4}$/, ''), netWorth: Math.round(h.netWorth) }))
  }, [data.history])

  const spentCats = plan.categories.filter((x) => x.spent > 0)
  const maxCat = spentCats[0]?.spent || 1
  const prevShort = monthLabel(shiftMonth(month, -1), { month: 'short' })

  return (
    <View>
      <Section title="Income and spending" action={null} style={{ marginTop: 0 }}>
        <Card>
          {hasCashData ? (
            <>
              <FlowChart months={months} />
              <Pressable role="button" aria-expanded={showTable} onPress={() => setShowTable((v) => !v)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 12 }}>
                {showTable ? <ChevronUp size={16} color={c.muted} /> : <ChevronDown size={16} color={c.muted} />}
                <Txt v="label" color="muted">{showTable ? 'Hide table' : 'Show as table'}</Txt>
              </Pressable>
              {showTable && (
                <View style={{ marginTop: 8 }} role="table">
                  <Row cells={['Month', 'Spent', 'Income', 'Kept']} head />
                  {months.map((m) => (
                    <Row
                      key={m.month}
                      cells={[monthLabel(m.month, { month: 'short', year: 'numeric' }), money(m.spent, { whole: true }), money(m.income, { whole: true }), money(m.income - m.spent, { whole: true })]}
                      danger={m.income - m.spent < 0}
                    />
                  ))}
                </View>
              )}
            </>
          ) : (
            <EmptyState icon={ChartColumn} title="Nothing to compare yet" body="Add or import transactions and this chart fills in month by month." />
          )}
        </Card>
        {hasCashData && (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
            <Card style={{ flex: 1, padding: 14 }}>
              <Txt v="small" color="muted" style={{ fontWeight: '600' }}>Average monthly spending</Txt>
              <Txt v="h2" num style={{ marginTop: 2 }}>{avgSpend ? money(avgSpend, { whole: true }) : '—'}</Txt>
              <Txt v="tiny" color="faint" style={{ fontWeight: '500' }}>
                {complete.length ? `Last ${complete.length} full month${complete.length === 1 ? '' : 's'}` : 'Needs one full month'}
              </Txt>
            </Card>
            <Card style={{ flex: 1, padding: 14 }}>
              <Txt v="small" color="muted" style={{ fontWeight: '600' }}>Kept from income, {monthLabel(month, { month: 'short' })}</Txt>
              <Txt v="h2" num color={savingsRate !== null && savingsRate < 0 ? 'brick' : 'ink'} style={{ marginTop: 2 }}>
                {savingsRate === null ? '—' : `${Math.round(savingsRate * 100)}%`}
              </Txt>
              <Txt v="tiny" color="faint" style={{ fontWeight: '500' }}>
                {savingsRate === null ? 'No income recorded' : money(plan.earned - plan.spent, { whole: true })}
              </Txt>
            </Card>
          </View>
        )}
      </Section>

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 28, marginBottom: 10 }}>
        <Txt v="h2" role="heading" style={{ flexShrink: 1 }}>Where the money went</Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <IconButton icon={ChevronLeft} label="Previous month" size={34} onPress={() => setMonth(shiftMonth(month, -1))} />
          <Txt v="label" style={{ minWidth: 68, textAlign: 'center' }}>{monthLabel(month, { month: 'short', year: 'numeric' })}</Txt>
          <IconButton
            icon={ChevronRight}
            label="Next month"
            size={34}
            color={month >= current ? c.line : undefined}
            onPress={() => month < current && setMonth(shiftMonth(month, 1))}
          />
        </View>
      </View>
      {spentCats.length ? (
        <>
          <Card padded={false}>
            {spentCats.map((x, i) => {
              const before = prevBy[x.name] || 0
              const diff = x.spent - before
              return (
                <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                  <CategoryIcon name={x.name} size={34} />
                  <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                      <Txt v="strong" numberOfLines={1} style={{ flexShrink: 1 }}>{x.name}</Txt>
                      <Txt v="strong" num style={{ fontWeight: '800' }}>{money(x.spent, { whole: true })}</Txt>
                    </View>
                    <Progress value={x.spent} max={maxCat} color={categoryMeta(x.name).color} height={5} label={`${x.name} share`} />
                    <Txt v="tiny" color="muted" num style={{ fontWeight: '500' }}>
                      {Math.round(x.share * 100)}% of spending
                      {before > 0 ? (Math.round(diff) === 0 ? `, same as ${prevShort}` : `, ${diff > 0 ? '+' : '−'}${money(Math.abs(diff), { whole: true })} vs ${prevShort}`) : ''}
                    </Txt>
                  </View>
                </View>
              )
            })}
          </Card>
          <Card padded={false} style={{ marginTop: 12 }}>
            <Txt v="h3" role="heading" style={{ paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.line }}>Top places</Txt>
            {places.map((p, i) => (
              <View key={p.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: i ? 1 : 0, borderTopColor: c.line }}>
                <CategoryIcon name={p.category} size={30} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt v="strong" numberOfLines={1}>{p.name}</Txt>
                  <Txt v="tiny" color="muted" style={{ fontWeight: '500' }}>
                    {p.count} time{p.count === 1 ? '' : 's'}
                  </Txt>
                </View>
                <Txt v="strong" num style={{ fontWeight: '800' }}>{money(p.total, { whole: true })}</Txt>
              </View>
            ))}
          </Card>
        </>
      ) : (
        <Card padded={false}>
          <EmptyState icon={ChartColumn} title={`No spending in ${monthLabel(month)}`} />
        </Card>
      )}

      <Section
        title="Net worth over time"
        action={null}
      >
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <Txt v="title" num>{money(summary.netWorth, { whole: true })}</Txt>
            <Button small variant="secondary" icon={Camera} label="Record today" disabled={!summary.netWorth} onPress={() => actions.recordSnapshot()} />
          </View>
          {trend.length >= 2 ? (
            <>
              <TrendDelta trend={trend} />
              <TrendChart trend={trend} />
            </>
          ) : (
            <EmptyState icon={LineChart} title="The trend appears after two days" body="Your net worth is recorded once a day while you use the app, so this line builds up on its own." style={{ paddingVertical: 20 }} />
          )}
        </Card>
      </Section>
    </View>
  )
}

function Row({ cells, head, danger }) {
  const { c } = useTheme()
  return (
    <View role="row" style={{ flexDirection: 'row', paddingVertical: 7, borderTopWidth: head ? 0 : 1, borderTopColor: c.line }}>
      {cells.map((cell, i) => (
        <Text
          key={i}
          role={head ? 'columnheader' : 'cell'}
          style={[
            { flex: i === 0 ? 1.3 : 1, textAlign: i === 0 ? 'left' : 'right', fontSize: 13, color: head ? c.muted : c.ink, fontWeight: head ? '600' : i === 3 ? '800' : '500' },
            NUM,
            i === 3 && danger && { color: c.brick }
          ]}
        >
          {cell}
        </Text>
      ))}
    </View>
  )
}

/** Six months of spending (ink) next to income (leaf). Tap a month to read its numbers. */
function FlowChart({ months }) {
  const { c } = useTheme()
  const [picked, setPicked] = useState(months.length - 1)
  const H = 168
  const top = niceMax(Math.max(...months.map((m) => Math.max(m.spent, m.income))))
  const sel = months[picked]
  return (
    <View>
      <View style={{ flexDirection: 'row', gap: 16, marginBottom: 10 }}>
        <Legend color={c.ink} label="Spent" />
        <Legend color={c.leaf} label="Income" />
      </View>
      <View role="status" style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, marginBottom: 10 }}>
        <Txt v="label">{monthLabel(sel.month, { month: 'long' })}</Txt>
        <Txt v="small" color="muted" num>
          Spent <Text style={{ color: c.ink, fontWeight: '800' }}>{money(sel.spent, { whole: true })}</Text>
        </Txt>
        <Txt v="small" color="muted" num>
          Income <Text style={{ color: c.ink, fontWeight: '800' }}>{money(sel.income, { whole: true })}</Text>
        </Txt>
      </View>
      <View style={{ flexDirection: 'row' }} role="img" aria-label="Bar chart of income and spending for the last six months">
        <View style={{ width: 44, height: H, justifyContent: 'space-between' }}>
          {[top, top / 2, 0].map((v) => (
            <Text key={v} style={[{ fontSize: 11, color: c.muted, textAlign: 'right', paddingRight: 6, marginTop: v === top ? -6 : 0, marginBottom: v === 0 ? -6 : 0 }, NUM]}>
              {compactMoney(v)}
            </Text>
          ))}
        </View>
        <View style={{ flex: 1 }}>
          <View style={{ height: H }}>
            {[0, 0.5, 1].map((f) => (
              <View key={f} style={{ position: 'absolute', left: 0, right: 0, top: f * H, height: 1, backgroundColor: c.line }} />
            ))}
            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'flex-end' }}>
              {months.map((m, i) => (
                <Pressable
                  key={m.month}
                  role="button"
                  aria-label={`${m.label}: spent ${money(m.spent, { whole: true })}, income ${money(m.income, { whole: true })}`}
                  onPress={() => setPicked(i)}
                  style={{ flex: 1, height: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 2, backgroundColor: i === picked ? c.sunken : 'transparent', borderTopLeftRadius: 6, borderTopRightRadius: 6 }}
                >
                  <Bar h={(m.spent / top) * H} color={c.ink} />
                  <Bar h={(m.income / top) * H} color={c.leaf} />
                </Pressable>
              ))}
            </View>
          </View>
          <View style={{ flexDirection: 'row', marginTop: 6 }}>
            {months.map((m, i) => (
              <Text key={m.month} style={{ flex: 1, textAlign: 'center', fontSize: 11, fontWeight: i === picked ? '800' : '500', color: i === picked ? c.ink : c.muted }}>
                {m.label}
              </Text>
            ))}
          </View>
        </View>
      </View>
    </View>
  )
}

function Bar({ h, color }) {
  return <View style={{ width: 12, height: Math.max(h, h > 0 ? 2 : 0), backgroundColor: color, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
}

function Legend({ color, label }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: color }} />
      <Txt v="small" color="muted" style={{ fontWeight: '600' }}>{label}</Txt>
    </View>
  )
}

function TrendDelta({ trend }) {
  const first = trend[0].netWorth
  const last = trend[trend.length - 1].netWorth
  const diff = last - first
  return (
    <Txt v="small" color="muted">
      <Txt v="small" num color={diff > 0 ? 'leaf' : diff < 0 ? 'brick' : 'ink'} style={{ fontWeight: '800' }}>
        {money(diff, { whole: true, sign: true })}
      </Txt>{' '}
      since {trend[0].label}
    </Txt>
  )
}

/** Net worth line over real time (gaps between snapshots stay proportional). Tap to read a day. */
function TrendChart({ trend }) {
  const { c } = useTheme()
  const [w, setW] = useState(0)
  const [picked, setPicked] = useState(trend.length - 1)
  const H = 170
  const padL = 46
  const padR = 10
  const t0 = trend[0].t
  const t1 = trend[trend.length - 1].t
  const vals = trend.map((p) => p.netWorth)
  let lo = Math.min(...vals)
  let hi = Math.max(...vals)
  if (hi === lo) {
    hi += 1
    lo -= 1
  }
  const pad = (hi - lo) * 0.12
  lo -= pad
  hi += pad
  const plotW = Math.max(w - padL - padR, 1)
  const x = (t) => padL + ((t - t0) / Math.max(t1 - t0, 1)) * plotW
  const y = (v) => 8 + (1 - (v - lo) / (hi - lo)) * (H - 16)
  const line = trend.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.netWorth).toFixed(1)}`).join(' ')
  const area = `${line} L${x(t1).toFixed(1)},${H} L${x(t0).toFixed(1)},${H} Z`
  const sel = trend[Math.min(picked, trend.length - 1)]

  function pick(evt) {
    const lx = evt?.nativeEvent?.locationX
    if (typeof lx !== 'number') return
    let best = 0
    trend.forEach((p, i) => {
      if (Math.abs(x(p.t) - lx) < Math.abs(x(trend[best].t) - lx)) best = i
    })
    setPicked(best)
  }

  return (
    <View style={{ marginTop: 14 }}>
      <Txt v="small" color="muted" role="status">
        {shortDate(sel.day)}: <Text style={[{ color: c.ink, fontWeight: '800' }, NUM]}>{money(sel.netWorth, { whole: true })}</Text>
      </Txt>
      <Pressable
        onLayout={(e) => setW(e.nativeEvent.layout.width)}
        onPress={pick}
        role="img"
        aria-label={`Net worth from ${trend[0].label} to ${trend[trend.length - 1].label}`}
        style={{ height: H, marginTop: 8 }}
      >
        {w > 0 && (
          <Svg width={w} height={H}>
            <Defs>
              <LinearGradient id="nw" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={c.ink} stopOpacity={0.12} />
                <Stop offset="1" stopColor={c.ink} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            {[0, 0.5, 1].map((f) => (
              <Line key={f} x1={padL} x2={w - padR} y1={8 + f * (H - 16)} y2={8 + f * (H - 16)} stroke={c.line} strokeWidth={1} />
            ))}
            <Path d={area} fill="url(#nw)" />
            <Path d={line} stroke={c.ink} strokeWidth={2} fill="none" strokeLinejoin="round" />
            <Circle cx={x(sel.t)} cy={y(sel.netWorth)} r={5} fill={c.ink} stroke={c.surface} strokeWidth={2} />
          </Svg>
        )}
        <Text style={[{ position: 'absolute', left: 0, top: 0, width: padL - 6, textAlign: 'right', fontSize: 11, color: c.muted }, NUM]}>{compactMoney(hi - pad)}</Text>
        <Text style={[{ position: 'absolute', left: 0, bottom: 0, width: padL - 6, textAlign: 'right', fontSize: 11, color: c.muted }, NUM]}>{compactMoney(lo + pad)}</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginLeft: padL, marginTop: 4 }}>
        <Txt v="tiny" color="muted" style={{ fontWeight: '500' }}>{trend[0].label}</Txt>
        <Txt v="tiny" color="muted" style={{ fontWeight: '500' }}>{trend[trend.length - 1].label}</Txt>
      </View>
    </View>
  )
}
