import React from 'react'
import { View, Text } from 'react-native'
import { useTheme } from './theme'
import { categoryMeta } from './categories'
import { money } from './format'
import { NUM } from './kit'

/**
 * The month's money as one bar (same as the web app). Each category you spent on takes its
 * share; what is left stays empty. The tick marks where an even pace would be today.
 */
export default function MoneyStrip({ plan, today = new Date(), showLegend = true, height = 14 }) {
  const { c } = useTheme()
  const { available, spent, categories, month, daysInMonth } = plan
  const scale = Math.max(available, spent, 1)
  const spentCats = categories.filter((x) => x.spent > 0)
  const isCurrent = month === `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  const pace = isCurrent && available > 0 ? (available * today.getDate()) / daysInMonth : null
  const paceLeft = pace !== null ? Math.min(pace / scale, 1) : null
  const budgetLine = spent > available && available > 0 ? available / scale : null

  const legend = spentCats.slice(0, 4)
  const restTotal = spentCats.slice(4).reduce((sum, x) => sum + x.spent, 0)
  const segments = restTotal > 0 ? [...legend, { name: 'Everything else', spent: restTotal, rest: true }] : legend
  const colorOf = (x) => (x.rest ? c.faint : categoryMeta(x.name).color)

  return (
    <View>
      <View style={{ paddingTop: paceLeft !== null ? 18 : 0 }}>
        {paceLeft !== null && (
          <Text
            aria-hidden
            style={{
              position: 'absolute',
              top: 0,
              left: `${Math.min(Math.max(paceLeft * 100, 6), 94)}%`,
              transform: [{ translateX: -16 }],
              fontSize: 11,
              fontWeight: '800',
              color: c.muted
            }}
          >
            Today
          </Text>
        )}
        <View
          role="img"
          aria-label={`${money(spent, { whole: true })} spent of ${money(available, { whole: true })}`}
          style={{ flexDirection: 'row', height, borderRadius: height, overflow: 'hidden', backgroundColor: c.sunken }}
        >
          {segments.map((x, i) => (
            <View
              key={x.name}
              style={{
                width: `${(x.spent / scale) * 100}%`,
                minWidth: 3,
                height,
                backgroundColor: colorOf(x),
                borderRightWidth: i < segments.length - 1 ? 2 : 0,
                borderRightColor: c.surface
              }}
            />
          ))}
        </View>
        {paceLeft !== null && (
          <View aria-hidden style={{ position: 'absolute', left: `${paceLeft * 100}%`, marginLeft: -1, top: 14, width: 2, height: height + 8, borderRadius: 1, backgroundColor: c.ink }} />
        )}
        {budgetLine !== null && (
          <View aria-hidden style={{ position: 'absolute', left: `${budgetLine * 100}%`, marginLeft: -1.5, bottom: -4, width: 3, height: height + 8, borderRadius: 2, backgroundColor: c.brick }} />
        )}
      </View>
      {showLegend && legend.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 14, rowGap: 6, marginTop: 12 }}>
          {segments.map((x) => (
            <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colorOf(x) }} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: c.ink }}>{x.name}</Text>
              <Text style={[{ fontSize: 13, color: c.muted }, NUM]}>{money(x.spent, { whole: true })}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  )
}
