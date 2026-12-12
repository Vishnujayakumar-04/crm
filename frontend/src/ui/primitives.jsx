import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { X, CheckCircle2, AlertTriangle, Info } from 'lucide-react'
import { categoryMeta } from './categories'
import { money } from './format'

// ---------------------------------------------------------------------------
// App-wide helpers (toast + confirm) without prop drilling
// ---------------------------------------------------------------------------

export const UIContext = createContext({ toast: () => {}, confirm: async () => false })
export const useUI = () => useContext(UIContext)

export function cx(...parts) {
  return parts.filter(Boolean).join(' ')
}

// ---------------------------------------------------------------------------
// Buttons
// ---------------------------------------------------------------------------

const BUTTON_VARIANTS = {
  primary: 'bg-gradient-to-br from-brand-500 to-brand-600 text-white shadow-[0_6px_18px_-6px_rgb(16_185_129/0.55)] hover:brightness-110',
  secondary: 'bg-surface text-ink border border-line hover:bg-sunken',
  quiet: 'bg-sunken text-ink hover:bg-line/70',
  ghost: 'text-ink hover:bg-sunken',
  danger: 'bg-brick text-white hover:opacity-90',
  'danger-quiet': 'text-brick hover:bg-brick/10'
}
const BUTTON_SIZES = {
  sm: 'h-9 px-3 text-sm gap-1.5 rounded-lg',
  md: 'h-11 px-4 text-[15px] gap-2 rounded-xl',
  lg: 'h-12 px-5 text-base gap-2 rounded-xl'
}

export function Button({ variant = 'primary', size = 'md', icon: Icon, block, className, children, type = 'button', ...rest }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex items-center justify-center font-bold transition-colors duration-150 disabled:opacity-50',
        BUTTON_VARIANTS[variant],
        BUTTON_SIZES[size],
        block ? 'w-full min-w-0 flex-1' : 'shrink-0',
        className
      )}
      {...rest}
    >
      {Icon && <Icon size={size === 'sm' ? 16 : 18} strokeWidth={2.2} aria-hidden="true" />}
      {children}
    </button>
  )
}

export function IconButton({ icon: Icon, label, size = 40, className, iconSize = 19, ...rest }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full text-ink transition-colors hover:bg-sunken', className)}
      style={{ width: size, height: size }}
      {...rest}
    >
      <Icon size={iconSize} strokeWidth={2} aria-hidden="true" />
    </button>
  )
}

/** Pill used for picking one option from a short list (categories, payment methods). */
export function Chip({ selected, children, icon: Icon, color, className, ...rest }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cx(
        'inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors',
        selected ? 'border-ink bg-ink text-paper' : 'border-line bg-surface text-ink hover:bg-sunken',
        className
      )}
      {...rest}
    >
      {Icon && <Icon size={15} strokeWidth={2.2} style={!selected && color ? { color } : undefined} aria-hidden="true" />}
      {children}
    </button>
  )
}

/** Two-to-four way switch. */
export function Segmented({ value, onChange, options, className, size = 'md', label }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex rounded-xl bg-sunken p-1', className)}>
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            className={cx(
              'flex-1 rounded-lg font-bold transition-colors',
              size === 'sm' ? 'h-8 px-2 text-[13px]' : 'h-9 px-3 text-sm',
              active ? 'bg-surface text-ink shadow-card' : 'text-muted hover:text-ink'
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Form fields
// ---------------------------------------------------------------------------

export function Field({ label, hint, error, children, htmlFor, className, optional }) {
  return (
    <div className={cx('space-y-1.5', className)}>
      {label && (
        <label htmlFor={htmlFor} className="flex items-baseline justify-between text-sm font-bold text-ink">
          <span>{label}</span>
          {optional && <span className="text-xs font-medium text-faint">Optional</span>}
        </label>
      )}
      {children}
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-brick">
          {error}
        </p>
      ) : (
        hint && <p className="text-[13px] text-muted">{hint}</p>
      )}
    </div>
  )
}

export function TextInput({ className, invalid, ...rest }) {
  return <input className={cx('field-input', className)} aria-invalid={invalid || undefined} {...rest} />
}

export function SelectInput({ className, children, ...rest }) {
  return (
    <select className={cx('field-input appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9', className)} style={{ backgroundImage: CHEVRON }} {...rest}>
      {children}
    </select>
  )
}
const CHEVRON = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23929b97' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E")`

/** ₹-prefixed amount field. `big` is the hero input at the top of a sheet. */
export function MoneyInput({ big, className, invalid, ...rest }) {
  if (big) {
    // The input grows with what is typed so the ₹ stays next to the number
    const chars = String(rest.value ?? '').length || 1
    return (
      <div className={cx('flex items-baseline justify-center gap-1.5 overflow-hidden border-b-2 pb-2 transition-colors', invalid ? 'border-brick' : 'border-line focus-within:border-brand', className)}>
        <span className={cx('text-[32px] font-extrabold', rest.value ? 'text-ink' : 'text-faint')}>₹</span>
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          aria-invalid={invalid || undefined}
          style={{ width: `${Math.min(chars, 12) + 0.4}ch` }}
          className="num min-w-0 max-w-full bg-transparent text-left text-[44px] font-extrabold leading-none tracking-tight text-ink outline-none placeholder:text-faint/50"
          {...rest}
        />
      </div>
    )
  }
  return (
    <div className="relative">
      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 font-bold text-faint">₹</span>
      <input inputMode="decimal" autoComplete="off" className={cx('field-input num pl-8', className)} aria-invalid={invalid || undefined} {...rest} />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Display
// ---------------------------------------------------------------------------

export function Section({ title, action, children, className, id }) {
  return (
    <section className={cx('space-y-3', className)} aria-labelledby={id}>
      {(title || action) && (
        <div className="flex min-h-[28px] items-center justify-between gap-3">
          {title && (
            <h2 id={id} className="text-[17px] font-extrabold">
              {title}
            </h2>
          )}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function LinkButton({ children, className, ...rest }) {
  return (
    <button type="button" className={cx('rounded-md text-sm font-bold text-brand hover:underline', className)} {...rest}>
      {children}
    </button>
  )
}

export function CategoryIcon({ name, kind = 'expense', size = 40 }) {
  const meta = categoryMeta(name, kind)
  const Icon = meta.icon
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ width: size, height: size, backgroundColor: `${meta.color}1f`, color: meta.color }}
      aria-hidden="true"
    >
      <Icon size={Math.round(size * 0.46)} strokeWidth={2.2} />
    </span>
  )
}

export function Progress({ value = 0, max = 1, color, tone, height = 6, className, label }) {
  const ratio = max > 0 ? Math.max(0, Math.min(value / max, 1)) : 0
  const fill = tone === 'over' ? 'rgb(var(--brick))' : tone === 'warn' ? 'rgb(var(--amber))' : color || 'rgb(var(--ink))'
  return (
    <div
      className={cx('w-full overflow-hidden rounded-full bg-sunken', className)}
      style={{ height }}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(ratio * 100)}
    >
      <div className="h-full rounded-full transition-[width] duration-500 ease-out" style={{ width: `${ratio * 100}%`, backgroundColor: fill }} />
    </div>
  )
}

export function Amount({ value, kind, className, whole }) {
  const isIncome = kind === 'income'
  return (
    <span className={cx('num font-bold', isIncome ? 'text-leaf' : 'text-ink', className)}>
      {isIncome ? '+' : kind === 'expense' ? '−' : ''}
      {money(Math.abs(value), { whole })}
    </span>
  )
}

export function EmptyState({ icon: Icon, title, children, action, className }) {
  return (
    <div className={cx('flex flex-col items-center px-6 py-10 text-center', className)}>
      {Icon && (
        <span className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-full bg-sunken text-muted">
          <Icon size={22} strokeWidth={2} aria-hidden="true" />
        </span>
      )}
      <p className="font-extrabold text-ink">{title}</p>
      {children && <p className="mt-1 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function Avatar({ src, name, size = 36, className }) {
  const letters = String(name || 'U')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
  return src ? (
    <img src={src} alt="" className={cx('shrink-0 rounded-full object-cover', className)} style={{ width: size, height: size }} />
  ) : (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center rounded-full bg-ink font-extrabold text-paper', className)}
      style={{ width: size, height: size, fontSize: size * 0.38 }}
      aria-hidden="true"
    >
      {letters || 'U'}
    </span>
  )
}

// ---------------------------------------------------------------------------
// Sheet: bottom sheet on phones, centred dialog on larger screens
// ---------------------------------------------------------------------------

let openSheets = 0

export function Sheet({ open, onClose, title, description, children, footer, wide, labelledBy }) {
  const panelRef = useRef(null)
  const titleId = useId()
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return undefined
    const previouslyFocused = document.activeElement
    openSheets += 1
    document.body.style.overflow = 'hidden'

    function onKey(e) {
      if (e.key === 'Escape') {
        // only the top-most sheet closes
        const panels = document.querySelectorAll('[data-sheet-panel]')
        if (panels[panels.length - 1] === panelRef.current) {
          e.stopPropagation()
          onCloseRef.current?.()
        }
      }
      if (e.key === 'Tab' && panelRef.current) {
        const focusables = panelRef.current.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
        if (!focusables.length) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    // Focus the first input (or the panel) once mounted
    const t = setTimeout(() => {
      const target = panelRef.current?.querySelector('[data-autofocus]') || panelRef.current
      target?.focus({ preventScroll: true })
    }, 30)

    return () => {
      clearTimeout(t)
      document.removeEventListener('keydown', onKey)
      openSheets -= 1
      if (openSheets <= 0) {
        openSheets = 0
        document.body.style.overflow = ''
      }
      if (previouslyFocused && typeof previouslyFocused.focus === 'function') previouslyFocused.focus({ preventScroll: true })
    }
  }, [open])

  if (!open) return null
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center md:items-center md:p-6">
      <div className="anim-backdrop absolute inset-0 bg-[rgb(10_14_13/0.48)] backdrop-blur-[2px]" onClick={() => onClose?.()} aria-hidden="true" />
      <div
        ref={panelRef}
        data-sheet-panel
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy || titleId}
        tabIndex={-1}
        className={cx(
          'anim-sheet relative flex max-h-[92dvh] w-full flex-col bg-surface shadow-sheet outline-none',
          'rounded-t-[28px] md:rounded-3xl',
          wide ? 'md:max-w-3xl' : 'md:max-w-lg'
        )}
      >
        <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-line md:hidden" aria-hidden="true" />
        {title && (
          <div className="flex shrink-0 items-start justify-between gap-3 px-5 pb-2 pt-3 md:px-6 md:pt-5">
            <div className="min-w-0">
              <h2 id={titleId} className="text-lg font-extrabold">
                {title}
              </h2>
              {description && <p className="mt-0.5 text-sm text-muted">{description}</p>}
            </div>
            <IconButton icon={X} label="Close" onClick={() => onClose?.()} className="-mr-2 -mt-1 text-muted" />
          </div>
        )}
        <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5 md:px-6">{children}</div>
        {footer && <div className="pb-safe shrink-0 border-t border-line px-5 py-3 md:px-6 md:py-4">{footer}</div>}
      </div>
    </div>,
    document.body
  )
}

/** Confirmation dialog driven by UIContext.confirm(). */
export function ConfirmDialog({ state, onResolve }) {
  const [typed, setTyped] = useState('')
  useEffect(() => setTyped(''), [state])
  if (!state) return null
  const needsTyping = Boolean(state.typeToConfirm)
  const ok = !needsTyping || typed.trim().toUpperCase() === state.typeToConfirm
  return (
    <Sheet
      open
      onClose={() => onResolve(false)}
      title={state.title}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={() => onResolve(false)}>
            {state.cancelLabel || 'Cancel'}
          </Button>
          <Button variant={state.danger ? 'danger' : 'primary'} block disabled={!ok} onClick={() => onResolve(true)} data-autofocus={!needsTyping || undefined}>
            {state.confirmLabel || 'Confirm'}
          </Button>
        </div>
      }
    >
      {state.message && <p className="text-[15px] text-muted">{state.message}</p>}
      {needsTyping && (
        <Field label={`Type ${state.typeToConfirm} to confirm`} className="mt-4" htmlFor="confirm-type">
          <TextInput id="confirm-type" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-autofocus />
        </Field>
      )}
    </Sheet>
  )
}

// ---------------------------------------------------------------------------
// Toasts
// ---------------------------------------------------------------------------

const TOAST_ICON = { success: CheckCircle2, error: AlertTriangle, info: Info }

export function Toasts({ toasts, onDismiss }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 bottom-[calc(84px+env(safe-area-inset-bottom,0px))] z-[60] flex flex-col items-center gap-2 px-4 md:bottom-6 md:left-auto md:right-6 md:items-end"
    >
      {toasts.map((t) => {
        const Icon = TOAST_ICON[t.type] || Info
        return (
          <div key={t.id} role={t.type === 'error' ? 'alert' : 'status'} className="anim-toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl bg-ink px-4 py-3 text-paper shadow-lift">
            <Icon size={18} className={cx('mt-0.5 shrink-0', t.type === 'error' ? 'text-brick' : t.type === 'success' ? 'text-leaf' : 'text-faint')} aria-hidden="true" />
            <p className="flex-1 text-sm font-semibold leading-snug">{t.message}</p>
            {t.action && (
              <button type="button" className="shrink-0 text-sm font-extrabold text-brand-300 hover:underline" onClick={() => { t.action.onClick(); onDismiss(t.id) }}>
                {t.action.label}
              </button>
            )}
            <button type="button" aria-label="Dismiss" className="-mr-1 shrink-0 rounded-full p-0.5 text-faint hover:text-paper" onClick={() => onDismiss(t.id)}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
