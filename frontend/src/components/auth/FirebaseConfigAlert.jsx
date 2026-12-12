import { useState } from 'react'
import { AlertTriangle, ChevronDown, ChevronUp, Copy, Check, ExternalLink } from 'lucide-react'

/** Shown only when the build has no Firebase settings (normally never: they are built in). */
export default function FirebaseConfigAlert() {
  const [expanded, setExpanded] = useState(false)
  const [copied, setCopied] = useState(false)

  const envTemplate = `# frontend/.env.local
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...`

  function handleCopy() {
    navigator.clipboard.writeText(envTemplate)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className="mb-6 rounded-2xl border border-amber/30 bg-amber/10 p-4 text-ink">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5">
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber" aria-hidden="true" />
          <div>
            <h2 className="text-sm font-bold">Supabase is not set up</h2>
            <p className="mt-0.5 text-[13px] leading-relaxed text-muted">
              Sign-in needs your Supabase project settings in <code>frontend/.env.local</code>.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted hover:bg-amber/15 hover:text-ink"
          aria-label={expanded ? 'Hide setup steps' : 'Show setup steps'}
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>

      {expanded && (
        <div className="mt-4 space-y-3 border-t border-amber/25 pt-3 text-[13px]">
          <ol className="list-inside list-decimal space-y-1.5 text-muted">
            <li>
              Open the{' '}
              <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 font-bold text-ink underline">
                Supabase dashboard <ExternalLink size={11} />
              </a>
              .
            </li>
            <li>Turn on <strong className="text-ink">Authentication → Providers → Email</strong>.</li>
            <li>In <strong className="text-ink">Project Settings → API</strong>, copy your Project URL and Publishable/Anon key.</li>
            <li>Paste the values into <code>frontend/.env.local</code> and restart the app.</li>
          </ol>
          <div className="relative overflow-x-auto rounded-xl bg-[#172026] p-3 font-mono text-[11px] text-[#E9EEEA]">
            <button
              type="button"
              onClick={handleCopy}
              className="absolute right-2 top-2 flex items-center gap-1 rounded-md bg-white/10 px-2 py-1 text-[11px] font-semibold hover:bg-white/20"
            >
              {copied ? <Check size={11} /> : <Copy size={11} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <pre>{envTemplate}</pre>
          </div>
        </div>
      )}
    </div>
  )
}
