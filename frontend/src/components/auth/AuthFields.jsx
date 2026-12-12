import { AlertCircle, Eye, EyeOff, Loader2 } from 'lucide-react'

/** Labelled text input with an optional leading icon and trailing control. */
export function TextField({ id, label, icon: Icon, optional = false, hint, right, labelAside, className = '', ...inputProps }) {
  return (
    <div className={className}>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-bold text-ink">
          {label}
        </label>
        {labelAside ?? (optional ? <span className="text-[13px] font-semibold text-faint">Optional</span> : null)}
      </div>
      <div className="relative">
        {Icon && <Icon size={18} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-faint" aria-hidden="true" />}
        <input
          id={id}
          className={`field-input h-12 text-[15px] font-medium ${Icon ? 'pl-11' : ''} ${right ? 'pr-12' : ''}`}
          aria-describedby={hint ? `${id}-hint` : undefined}
          {...inputProps}
        />
        {right && <div className="absolute right-1.5 top-1/2 -translate-y-1/2">{right}</div>}
      </div>
      {hint && (
        <p id={`${id}-hint`} className="mt-2 text-[13px] font-medium text-muted">
          {hint}
        </p>
      )}
    </div>
  )
}

/** Password input with a show / hide button. */
export function PasswordField({ show, onToggleShow, ...props }) {
  return (
    <TextField
      {...props}
      type={show ? 'text' : 'password'}
      right={
        onToggleShow ? (
          <button
            type="button"
            onClick={onToggleShow}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-faint transition-colors hover:bg-sunken hover:text-ink"
            aria-label={show ? 'Hide password' : 'Show password'}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        ) : null
      }
    />
  )
}

export function FormError({ children }) {
  if (!children) return null
  return (
    <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-brick/25 bg-brick/10 px-3.5 py-3 text-sm font-semibold text-brick">
      <AlertCircle size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>{children}</span>
    </div>
  )
}

export function SubmitButton({ loading, loadingLabel, children, ...rest }) {
  return (
    <button type="submit" disabled={loading} className="btn-primary h-12 w-full text-[15px]" {...rest}>
      {loading ? (
        <>
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
          {loadingLabel}
        </>
      ) : (
        children
      )}
    </button>
  )
}

export function TextLink({ children, className = '', ...rest }) {
  return (
    <button type="button" className={`font-bold text-brand underline-offset-4 hover:underline ${className}`} {...rest}>
      {children}
    </button>
  )
}

/** Quiet line under a form: "New here? Create account" */
export function FormFooter({ children }) {
  return <p className="mt-8 border-t border-line pt-6 text-center text-[15px] text-muted">{children}</p>
}

/** Big tick or warning shown after an action finishes (email sent, password saved...). */
export function Outcome({ icon: Icon, tone = 'leaf', title, children, actions }) {
  const toneClass = tone === 'brick' ? 'bg-brick/10 text-brick' : 'bg-leaf/10 text-leaf'
  return (
    <div>
      <div className={`flex h-12 w-12 items-center justify-center rounded-2xl ${toneClass}`}>
        <Icon size={24} aria-hidden="true" />
      </div>
      <h2 className="mt-5 text-xl font-extrabold tracking-tight">{title}</h2>
      <div className="mt-2 text-[15px] leading-relaxed text-muted">{children}</div>
      {actions && <div className="mt-7 space-y-3">{actions}</div>}
    </div>
  )
}
