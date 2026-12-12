import { useState } from 'react'
import { Mail, ArrowLeft, MailCheck } from 'lucide-react'
import { sendPasswordReset, formatAuthError, isSupabaseConfigured } from '../../utils/supabase'
import FirebaseConfigAlert from './FirebaseConfigAlert'
import { TextField, FormError, SubmitButton, Outcome } from './AuthFields'

export default function ForgotPasswordPage({ onNavigate }) {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!email.trim()) {
      setError('Enter the email address you signed up with.')
      return
    }
    setLoading(true)
    try {
      await sendPasswordReset(email)
      setSent(true)
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const back = (
    <button type="button" onClick={() => onNavigate('login')} className="btn-secondary h-12 w-full text-[15px]">
      <ArrowLeft size={17} aria-hidden="true" />
      Back to sign in
    </button>
  )

  if (sent) {
    return (
      <Outcome icon={MailCheck} title="Check your email" actions={back}>
        We sent a link to set a new password to <strong className="font-bold text-ink">{email}</strong>. If it is not in your inbox in a minute,
        look in spam.
      </Outcome>
    )
  }

  return (
    <div>
      {!isSupabaseConfigured() && <FirebaseConfigAlert />}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormError>{error}</FormError>
        <TextField
          id="forgot-registered-email-address"
          label="Registered email address"
          icon={Mail}
          type="email"
          autoComplete="email"
          autoFocus
          placeholder="name@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <SubmitButton loading={loading} loadingLabel="Sending…">
          Send reset link
        </SubmitButton>
        {back}
      </form>
    </div>
  )
}
