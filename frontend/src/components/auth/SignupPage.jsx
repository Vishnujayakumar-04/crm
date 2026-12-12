import { useState } from 'react'
import { Lock, Mail, User, Phone, Check, MailCheck, ArrowLeft } from 'lucide-react'
import { registerWithEmail, formatAuthError, isSupabaseConfigured } from '../../utils/supabase'
import FirebaseConfigAlert from './FirebaseConfigAlert'
import { TextField, PasswordField, FormError, SubmitButton, TextLink, FormFooter, Outcome } from './AuthFields'

/** Only what is needed to start. Photo, date of birth and the rest can be added in Profile. */
export default function SignupPage({ onNavigate, onSignupSuccess }) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')

  const longEnough = password.length >= 6
  const matches = confirmPassword.length > 0 && password === confirmPassword

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!fullName.trim()) return setError('Enter your name.')
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError('Enter a valid email address.')
    if (!longEnough) return setError('Use a password with at least 6 characters.')
    if (password !== confirmPassword) return setError('The two passwords do not match.')

    setLoading(true)
    try {
      const res = await registerWithEmail(email, password, fullName, { phone: phone.trim() })
      if (res?.needsConfirmation) {
        setConfirmEmail(res.email)
        setLoading(false)
        return
      }
      onSignupSuccess?.(res)
    } catch (err) {
      setError(formatAuthError(err))
      setLoading(false)
    }
  }

  if (confirmEmail) {
    return (
      <Outcome
        icon={MailCheck}
        title="Check your email"
        actions={
          <button type="button" onClick={() => onNavigate('login')} className="btn-primary h-12 w-full text-[15px]">
            <ArrowLeft size={17} aria-hidden="true" />
            Back to sign in
          </button>
        }
      >
        We sent a confirmation link to <strong className="font-bold text-ink">{confirmEmail}</strong>. Confirm your email and then sign in.
      </Outcome>
    )
  }

  return (
    <div>
      {!isSupabaseConfigured() && <FirebaseConfigAlert />}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormError>{error}</FormError>

        <TextField
          id="signup-full-name"
          label="Full name"
          icon={User}
          autoComplete="name"
          autoFocus
          placeholder="e.g. Vishnu J"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
        />
        <TextField
          id="signup-email-address"
          label="Email address"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="name@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <TextField
          id="signup-phone-number"
          label="Phone number"
          icon={Phone}
          optional
          type="tel"
          autoComplete="tel"
          placeholder="+91 98765 43210"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
        />
        <PasswordField
          id="signup-create-password"
          label="Create password"
          icon={Lock}
          autoComplete="new-password"
          placeholder="At least 6 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          show={showPassword}
          onToggleShow={() => setShowPassword((v) => !v)}
        />
        <PasswordField
          id="signup-confirm-password"
          label="Confirm password"
          icon={Lock}
          autoComplete="new-password"
          placeholder="Type it again"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          show={showPassword}
        />

        {password.length > 0 && (
          <ul className="space-y-1.5 text-[13px] font-semibold" aria-live="polite">
            <Requirement met={longEnough}>At least 6 characters</Requirement>
            <Requirement met={matches}>Both passwords match</Requirement>
          </ul>
        )}

        <SubmitButton loading={loading} loadingLabel="Creating account…">
          Create account
        </SubmitButton>
        <p className="text-center text-[13px] font-medium text-faint">You can add a photo, date of birth and more in Profile later.</p>
      </form>

      <FormFooter>
        Already have an account? <TextLink onClick={() => onNavigate('login')}>Sign in</TextLink>
      </FormFooter>
    </div>
  )
}

function Requirement({ met, children }) {
  return (
    <li className={`flex items-center gap-2 ${met ? 'text-leaf' : 'text-faint'}`}>
      <span className={`flex h-4 w-4 items-center justify-center rounded-full ${met ? 'bg-leaf/15' : 'bg-sunken'}`} aria-hidden="true">
        {met && <Check size={11} strokeWidth={3} />}
      </span>
      {children}
      <span className="sr-only"> {met ? '(done)' : '(not yet)'}</span>
    </li>
  )
}
