import { Sun, Moon } from 'lucide-react'
import BrandMark from '../../ui/BrandMark'
import AuthPreview from './AuthPreview'

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <BrandMark size={34} />
      <span className="text-[17px] font-extrabold tracking-tight text-ink">Portfolio CRM</span>
    </div>
  )
}

/**
 * Sign-in pages. Large screens: a panel showing an example month (drawn with the real Home
 * components, always in the dark palette) beside the form. Phones: just the form.
 */
export default function AuthLayout({ children, theme, onToggleTheme, title, subtitle }) {
  return (
    <div className="min-h-screen bg-paper text-ink lg:grid lg:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)]">
      <aside className="dark relative hidden min-h-screen flex-col justify-between overflow-hidden border-r border-white/10 bg-[#090D16] px-10 py-8 text-ink lg:flex xl:px-16">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-emerald-500/15 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-indigo-500/15 blur-3xl"
        />
        <div className="relative z-10">
          <Brand />
        </div>
        <div className="relative z-10 flex flex-1 items-center py-8">
          <div className="mx-auto w-full max-w-[520px]">
            <AuthPreview />
          </div>
        </div>
        <div className="relative z-10 flex items-center gap-2 text-[13px] font-semibold text-slate-400">
          <span className="inline-block h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
          Encrypted cloud sync via Supabase · Private to your account
        </div>
      </aside>

      <main className="relative flex min-h-screen flex-col overflow-hidden px-5 py-6 sm:px-10 sm:py-8">
        <div className="flex items-center justify-between">
          <div className="lg:invisible">
            <Brand />
          </div>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface/80 text-muted backdrop-blur-md transition-colors hover:bg-sunken hover:text-ink"
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {theme === 'dark' ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>
          )}
        </div>

        <div className="flex flex-1 items-center justify-center py-8">
          <div className="w-full max-w-[440px] rounded-3xl border border-line bg-surface/85 p-7 shadow-lift backdrop-blur-xl dark:border-white/10 sm:p-9">
            {title && <h1 className="text-[1.75rem] font-extrabold leading-tight tracking-[-0.025em] sm:text-[2rem]">{title}</h1>}
            {subtitle && <p className="mt-2 text-[14px] leading-relaxed text-muted sm:text-[15px]">{subtitle}</p>}
            <div className="mt-7">{children}</div>
          </div>
        </div>
      </main>
    </div>
  )
}
