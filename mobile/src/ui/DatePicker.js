import React, { useEffect, useState } from 'react'
import { View, Text, Pressable } from 'react-native'
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react-native'
import { useTheme, radius } from './theme'
import { Chip, IconButton, NUM } from './kit'
import { shortDate } from './format'
import { todayLocal, toLocalDateString, parseLocalDate, monthLabel, shiftMonth } from '../utils/portfolioSync'

const WEEK = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function yesterday() {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  return toLocalDateString(d)
}

/** Today / Yesterday chips plus a small month calendar for any other day. value = 'YYYY-MM-DD' */
export default function DatePicker({ value, onChange, allowClear, label = 'Date' }) {
  const { c } = useTheme()
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState((value || todayLocal()).slice(0, 7))
  useEffect(() => {
    if (value) setMonth(value.slice(0, 7))
  }, [value])

  const isToday = value === todayLocal()
  const isYesterday = value === yesterday()
  const other = value && !isToday && !isYesterday

  const [y, m] = month.split('-').map(Number)
  const first = new Date(y, m - 1, 1)
  const lead = (first.getDay() + 6) % 7 // Monday first
  const days = new Date(y, m, 0).getDate()
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  while (cells.length % 7) cells.push(null)

  return (
    <View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }} role="radiogroup" aria-label={label}>
        {!allowClear && <Chip label="Today" selected={isToday} onPress={() => { onChange(todayLocal()); setOpen(false) }} />}
        {!allowClear && <Chip label="Yesterday" selected={isYesterday} onPress={() => { onChange(yesterday()); setOpen(false) }} />}
        <Chip icon={CalendarDays} label={other ? shortDate(value) : allowClear ? 'Pick a date' : 'Other day'} selected={!!other} onPress={() => setOpen((v) => !v)} />
        {allowClear && value ? <Chip label="Clear" onPress={() => onChange('')} /> : null}
      </View>
      {open && (
        <View style={{ marginTop: 10, borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: 10, backgroundColor: c.surface }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <IconButton icon={ChevronLeft} label="Previous month" size={34} onPress={() => setMonth(shiftMonth(month, -1))} />
            <Text style={{ fontSize: 15, fontWeight: '800', color: c.ink }}>{monthLabel(month)}</Text>
            <IconButton icon={ChevronRight} label="Next month" size={34} onPress={() => setMonth(shiftMonth(month, 1))} />
          </View>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            {WEEK.map((d, i) => (
              <Text key={i} style={{ flex: 1, textAlign: 'center', fontSize: 12, fontWeight: '700', color: c.faint }}>
                {d}
              </Text>
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', marginTop: 4 }}>
            {cells.map((d, i) => {
              if (!d) return <View key={i} style={{ width: `${100 / 7}%`, height: 38 }} />
              const iso = `${month}-${String(d).padStart(2, '0')}`
              const on = iso === value
              const isNow = iso === todayLocal()
              const label = parseLocalDate(iso)?.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
              return (
                <Pressable
                  key={i}
                  role="button"
                  aria-label={label}
                  aria-selected={on}
                  onPress={() => {
                    onChange(iso)
                    setOpen(false)
                  }}
                  style={{ width: `${100 / 7}%`, height: 38, alignItems: 'center', justifyContent: 'center' }}
                >
                  <View style={{ width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? c.ink : 'transparent', borderWidth: isNow && !on ? 1 : 0, borderColor: c.brand }}>
                    <Text style={[{ fontSize: 14, fontWeight: on ? '800' : '600', color: on ? c.paper : c.ink }, NUM]}>{d}</Text>
                  </View>
                </Pressable>
              )
            })}
          </View>
        </View>
      )}
    </View>
  )
}
