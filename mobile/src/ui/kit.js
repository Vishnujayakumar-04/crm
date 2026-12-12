import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import {
  View,
  Text,
  Pressable,
  TextInput,
  Modal,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
  Animated,
  StyleSheet
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { X, CheckCircle2, AlertCircle, Info } from 'lucide-react-native'
import { useTheme, tint, radius } from './theme'
import { categoryMeta } from './categories'
import { money, initials, groupDigits } from './format'

// ---------------------------------------------------------------------------
// Toasts and confirm dialogs (custom, so they look the same and work on web too)
// ---------------------------------------------------------------------------

export const UIContext = createContext({ toast: () => {}, confirm: async () => false })
export const useUI = () => useContext(UIContext)

export const NUM = { fontVariant: ['tabular-nums'] }

// ---------------------------------------------------------------------------
// Text
// ---------------------------------------------------------------------------

const TEXT = {
  hero: { fontSize: 44, fontWeight: '800', letterSpacing: -1.5, lineHeight: 48 },
  title: { fontSize: 24, fontWeight: '800', letterSpacing: -0.5, lineHeight: 29 },
  h2: { fontSize: 18, fontWeight: '800', letterSpacing: -0.3, lineHeight: 23 },
  h3: { fontSize: 16, fontWeight: '800', lineHeight: 21 },
  body: { fontSize: 15, fontWeight: '500', lineHeight: 21 },
  strong: { fontSize: 15, fontWeight: '700', lineHeight: 21 },
  small: { fontSize: 13, fontWeight: '500', lineHeight: 18 },
  label: { fontSize: 13, fontWeight: '700', lineHeight: 18 },
  tiny: { fontSize: 11, fontWeight: '700', lineHeight: 14 }
}

/** <Txt v="h2" color="muted">…</Txt> — colour names come from the theme. */
export function Txt({ v = 'body', color = 'ink', num, style, children, ...rest }) {
  const { c } = useTheme()
  return (
    <Text style={[TEXT[v], { color: c[color] || color }, num && NUM, style]} {...rest}>
      {children}
    </Text>
  )
}

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------

export function Card({ style, children, padded = true, ...rest }) {
  const { c } = useTheme()
  return (
    <View
      style={[{ backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line }, padded && { padding: 18 }, style]}
      {...rest}
    >
      {children}
    </View>
  )
}

export function Divider({ style }) {
  const { c } = useTheme()
  return <View style={[{ height: StyleSheet.hairlineWidth * 2, backgroundColor: c.line }, style]} />
}

export function Section({ title, action, children, style }) {
  return (
    <View style={[{ marginTop: 28 }, style]}>
      {(title || action) && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          {title ? <Txt v="h2" role="heading">{title}</Txt> : <View />}
          {action ? <LinkButton label={action.label} onPress={action.onPress} /> : null}
        </View>
      )}
      {children}
    </View>
  )
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

export function Button({ label, onPress, variant = 'primary', icon: Icon, block, small, disabled, style, accessibilityLabel }) {
  const { c } = useTheme()
  const look = {
    primary: { bg: c.brand, fg: c.onBrand, border: c.brand },
    secondary: { bg: c.surface, fg: c.ink, border: c.line },
    quiet: { bg: c.sunken, fg: c.ink, border: c.sunken },
    ghost: { bg: 'transparent', fg: c.ink, border: 'transparent' },
    danger: { bg: c.brick, fg: '#FFFFFF', border: c.brick },
    'danger-quiet': { bg: 'transparent', fg: c.brick, border: 'transparent' }
  }[variant]
  return (
    <Pressable
      role="button"
      aria-label={accessibilityLabel}
      aria-disabled={disabled || undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          minHeight: small ? 38 : 50,
          paddingHorizontal: small ? 14 : 20,
          borderRadius: radius.md,
          backgroundColor: look.bg,
          borderWidth: 1,
          borderColor: look.border,
          opacity: disabled ? 0.5 : pressed ? 0.85 : 1
        },
        block && { flex: 1 },
        style
      ]}
    >
      {Icon ? <Icon size={small ? 16 : 18} color={look.fg} strokeWidth={2.2} /> : null}
      <Text style={{ color: look.fg, fontSize: small ? 14 : 16, fontWeight: '800' }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  )
}

export function IconButton({ icon: Icon, label, onPress, size = 40, color, style }) {
  const { c } = useTheme()
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? c.sunken : 'transparent' },
        style
      ]}
    >
      <Icon size={Math.round(size * 0.5)} color={color || c.ink} strokeWidth={2.2} />
    </Pressable>
  )
}

export function LinkButton({ label, onPress, color = 'brand', style }) {
  const { c } = useTheme()
  return (
    <Pressable role="button" onPress={onPress} hitSlop={10} style={style}>
      <Text style={{ color: c[color] || color, fontSize: 14, fontWeight: '800' }}>{label}</Text>
    </Pressable>
  )
}

export function Chip({ label, selected, onPress, icon: Icon, style }) {
  const { c } = useTheme()
  return (
    <Pressable
      role="radio"
      aria-checked={!!selected}
      onPress={onPress}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingHorizontal: 14,
          paddingVertical: 9,
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: selected ? c.ink : c.line,
          backgroundColor: selected ? c.ink : c.surface
        },
        style
      ]}
    >
      {Icon ? <Icon size={15} color={selected ? c.paper : c.muted} strokeWidth={2.2} /> : null}
      <Text style={{ color: selected ? c.paper : c.ink, fontSize: 14, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  )
}

/** Two to four options in one pill: Expense | Income */
export function Segmented({ options, value, onChange, label, style }) {
  const { c } = useTheme()
  return (
    <View role="radiogroup" aria-label={label} style={[{ flexDirection: 'row', backgroundColor: c.sunken, borderRadius: radius.md, padding: 4 }, style]}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <Pressable
            key={o.value}
            role="radio"
            aria-checked={on}
            onPress={() => onChange(o.value)}
            style={{
              flex: 1,
              alignItems: 'center',
              paddingVertical: 9,
              borderRadius: radius.sm,
              backgroundColor: on ? c.surface : 'transparent',
              ...(on ? { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 } : null)
            }}
          >
            <Text style={{ color: on ? c.ink : c.muted, fontSize: 14, fontWeight: on ? '800' : '700' }}>{o.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------

export function Field({ label, hint, error, optional, children, style }) {
  return (
    <View style={[{ marginTop: 18 }, style]}>
      {label ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
          <Txt v="label">{label}</Txt>
          {optional ? <Txt v="small" color="faint">Optional</Txt> : null}
        </View>
      ) : null}
      {children}
      {error ? (
        <Txt v="small" color="brick" style={{ marginTop: 6 }} role="alert">
          {error}
        </Txt>
      ) : hint ? (
        <Txt v="small" color="muted" style={{ marginTop: 6 }}>
          {hint}
        </Txt>
      ) : null}
    </View>
  )
}

export function Input({ invalid, style, label, ...rest }) {
  const { c } = useTheme()
  const [focused, setFocused] = useState(false)
  return (
    <TextInput
      aria-label={label}
      placeholderTextColor={c.faint}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      style={[
        {
          minHeight: 50,
          paddingHorizontal: 14,
          paddingVertical: 12,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: invalid ? c.brick : focused ? c.brand : c.line,
          backgroundColor: c.surface,
          color: c.ink,
          fontSize: 16,
          fontWeight: '600'
        },
        style
      ]}
      {...rest}
    />
  )
}

/** Amount entry with Indian digit grouping while typing. big = the hero amount in a sheet. */
export function MoneyInput({ value, onChangeText, big, invalid, label = 'Amount', placeholder = '0', autoFocus, style }) {
  const { c } = useTheme()
  const text = groupDigits(value)
  if (big) {
    return (
      <View style={[{ alignItems: 'center', borderBottomWidth: 2, borderBottomColor: invalid ? c.brick : c.brand, paddingVertical: 8 }, style]}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={[TEXT.hero, { color: text ? c.ink : c.faint, fontSize: 40, marginRight: 4 }]}>₹</Text>
          <TextInput
            aria-label={label}
            value={text}
            onChangeText={(t) => onChangeText(t.replace(/[^\d.]/g, ''))}
            keyboardType="decimal-pad"
            placeholder={placeholder}
            placeholderTextColor={c.faint}
            autoFocus={autoFocus}
            style={[TEXT.hero, NUM, { color: c.ink, fontSize: 40, minWidth: 60, paddingVertical: 4, textAlign: 'left' }, Platform.OS === 'web' && { width: `${Math.min(Math.max(text.length, 1), 12) + 0.6}ch`, outlineStyle: 'none' }]}
          />
        </View>
      </View>
    )
  }
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', minHeight: 46, borderRadius: radius.md, borderWidth: 1, borderColor: invalid ? c.brick : c.line, backgroundColor: c.surface, paddingHorizontal: 12 },
        style
      ]}
    >
      <Text style={{ color: c.faint, fontSize: 15, fontWeight: '700', marginRight: 4 }}>₹</Text>
      <TextInput
        aria-label={label}
        value={text}
        onChangeText={(t) => onChangeText(t.replace(/[^\d.]/g, ''))}
        keyboardType="decimal-pad"
        placeholder={placeholder}
        placeholderTextColor={c.faint}
        style={[NUM, { flex: 1, color: c.ink, fontSize: 15, fontWeight: '700', paddingVertical: 10 }, Platform.OS === 'web' && { outlineStyle: 'none', minWidth: 0 }]}
      />
    </View>
  )
}

// ---------------------------------------------------------------------------
// Data display
// ---------------------------------------------------------------------------

export function CategoryIcon({ name, kind = 'expense', size = 40 }) {
  const meta = categoryMeta(name, kind)
  const Icon = meta.icon
  return (
    <View
      aria-hidden
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: tint(meta.color, 0.12) }}
    >
      <Icon size={Math.round(size * 0.46)} color={meta.color} strokeWidth={2.2} />
    </View>
  )
}

export function Progress({ value = 0, max = 1, color, tone, height = 6, label, style }) {
  const { c } = useTheme()
  const ratio = max > 0 ? Math.max(0, Math.min(value / max, 1)) : 0
  const fill = tone === 'over' ? c.brick : tone === 'warn' ? c.amber : color || c.ink
  return (
    <View
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
      style={[{ height, borderRadius: height, backgroundColor: c.sunken, overflow: 'hidden' }, style]}
    >
      <View style={{ width: `${ratio * 100}%`, height, borderRadius: height, backgroundColor: fill }} />
    </View>
  )
}

export function Amount({ value, kind, whole, style, muted }) {
  const { c } = useTheme()
  const isIncome = kind === 'income'
  return (
    <Text style={[TEXT.strong, NUM, { color: muted ? c.muted : isIncome ? c.leaf : c.ink, fontWeight: '800' }, style]}>
      {isIncome ? '+' : kind === 'expense' ? '−' : ''}
      {money(Math.abs(value), { whole })}
    </Text>
  )
}

export function EmptyState({ icon: Icon, title, body, action, style }) {
  const { c } = useTheme()
  return (
    <View style={[{ alignItems: 'center', paddingHorizontal: 24, paddingVertical: 32 }, style]}>
      {Icon ? (
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: c.sunken, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
          <Icon size={22} color={c.muted} strokeWidth={2} />
        </View>
      ) : null}
      <Txt v="strong" style={{ textAlign: 'center', fontWeight: '800' }}>
        {title}
      </Txt>
      {body ? (
        <Txt v="small" color="muted" style={{ textAlign: 'center', marginTop: 4, maxWidth: 320 }}>
          {body}
        </Txt>
      ) : null}
      {action ? <View style={{ marginTop: 16 }}>{action}</View> : null}
    </View>
  )
}

export function Avatar({ uri, name, size = 36 }) {
  const { c } = useTheme()
  if (uri) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} accessibilityIgnoresInvertColors />
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: c.ink, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: c.paper, fontWeight: '800', fontSize: Math.round(size * 0.36) }}>{initials(name)}</Text>
    </View>
  )
}

// ---------------------------------------------------------------------------
// Bottom sheet (Modal)
// ---------------------------------------------------------------------------

export function Sheet({ visible, onClose, title, subtitle, children, footer, scroll = true }) {
  const { c } = useTheme()
  const insets = useSafeAreaInsets()
  const Body = scroll ? ScrollView : View
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Pressable aria-label="Close" style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={onClose} />
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ maxHeight: '94%' }}>
          <View
            role="dialog"
            aria-modal
            aria-label={title}
            style={{
              backgroundColor: c.surface,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              maxHeight: '100%',
              width: '100%',
              maxWidth: 640,
              alignSelf: 'center'
            }}
          >
            <View style={{ alignItems: 'center', paddingTop: 8 }}>
              <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: c.line }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', paddingHorizontal: 20, paddingTop: 12 }}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Txt v="h2" role="heading">{title}</Txt>
                {subtitle ? (
                  <Txt v="small" color="muted" style={{ marginTop: 4 }}>
                    {subtitle}
                  </Txt>
                ) : null}
              </View>
              <IconButton icon={X} label="Close" onPress={onClose} size={36} />
            </View>
            <Body
              style={scroll ? { flexGrow: 0 } : null}
              contentContainerStyle={scroll ? { paddingHorizontal: 20, paddingBottom: 20 } : undefined}
              keyboardShouldPersistTaps="handled"
            >
              {scroll ? children : <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>{children}</View>}
            </Body>
            {footer ? (
              <View
                style={{
                  flexDirection: 'row',
                  gap: 10,
                  paddingHorizontal: 20,
                  paddingTop: 12,
                  paddingBottom: Math.max(insets.bottom, 12) + 4,
                  borderTopWidth: 1,
                  borderTopColor: c.line,
                  backgroundColor: c.surface
                }}
              >
                {footer}
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  )
}

/** confirm({ title, message, confirmLabel, danger, typeToConfirm }) -> Promise<boolean> */
export function ConfirmDialog({ state, onResolve }) {
  const { c } = useTheme()
  const [typed, setTyped] = useState('')
  useEffect(() => setTyped(''), [state])
  if (!state) return null
  const blocked = state.typeToConfirm && typed.trim() !== state.typeToConfirm
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => onResolve(false)} statusBarTranslucent>
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Pressable aria-label="Cancel" style={[StyleSheet.absoluteFill, { backgroundColor: c.scrim }]} onPress={() => onResolve(false)} />
        <View role="alertdialog" aria-modal aria-label={state.title} style={{ width: '100%', maxWidth: 400, backgroundColor: c.surface, borderRadius: 22, padding: 22 }}>
          <Txt v="h2" role="heading">{state.title}</Txt>
          {state.message ? (
            <Txt v="body" color="muted" style={{ marginTop: 8 }}>
              {state.message}
            </Txt>
          ) : null}
          {state.typeToConfirm ? (
            <Field label={`Type ${state.typeToConfirm} to confirm`}>
              <Input label={`Type ${state.typeToConfirm} to confirm`} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} />
            </Field>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 22 }}>
            <Button label="Cancel" variant="secondary" block onPress={() => onResolve(false)} />
            <Button label={state.confirmLabel || 'OK'} variant={state.danger ? 'danger' : 'primary'} block disabled={blocked} onPress={() => onResolve(true)} />
          </View>
        </View>
      </View>
    </Modal>
  )
}

export function Toasts({ toasts, onDismiss }) {
  const insets = useSafeAreaInsets()
  if (!toasts.length) return null
  return (
    <View pointerEvents="box-none" aria-live="polite" style={{ position: 'absolute', left: 0, right: 0, bottom: insets.bottom + 92, alignItems: 'center', paddingHorizontal: 16, gap: 8 }}>
      {toasts.map((t) => (
        <ToastItem key={t.id} t={t} onDismiss={onDismiss} />
      ))}
    </View>
  )
}

function ToastItem({ t, onDismiss }) {
  const { c, scheme } = useTheme()
  const fade = useRef(new Animated.Value(0)).current
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }).start()
  }, [fade])
  const Icon = t.type === 'error' ? AlertCircle : t.type === 'info' ? Info : CheckCircle2
  const iconColor = t.type === 'error' ? c.brick : t.type === 'info' ? c.faint : c.leaf
  const bg = scheme === 'dark' ? c.sunken : c.ink
  const fg = scheme === 'dark' ? c.ink : c.paper
  return (
    <Animated.View
      role={t.type === 'error' ? 'alert' : 'status'}
      style={{ opacity: fade, flexDirection: 'row', alignItems: 'center', gap: 10, maxWidth: 520, width: '100%', backgroundColor: bg, borderRadius: 16, paddingVertical: 12, paddingLeft: 14, paddingRight: 8 }}
    >
      <Icon size={18} color={iconColor} strokeWidth={2.2} />
      <Text style={{ flex: 1, color: fg, fontSize: 14, fontWeight: '700' }}>{t.message}</Text>
      {t.action ? (
        <Pressable
          role="button"
          onPress={() => {
            t.action.onClick()
            onDismiss(t.id)
          }}
          hitSlop={8}
          style={{ paddingHorizontal: 10, paddingVertical: 6 }}
        >
          <Text style={{ color: c.brand, fontSize: 14, fontWeight: '800' }}>{t.action.label}</Text>
        </Pressable>
      ) : null}
      <Pressable role="button" aria-label="Dismiss" onPress={() => onDismiss(t.id)} hitSlop={8} style={{ padding: 6 }}>
        <X size={16} color={fg} strokeWidth={2.2} />
      </Pressable>
    </Animated.View>
  )
}
