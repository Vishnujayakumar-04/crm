import { useState, useEffect } from 'react'
import { Lock, CheckCircle2 } from 'lucide-react'
import { confirmNewPassword, formatAuthError } from '../../utils/supabase'
import { PasswordField, FormError, SubmitButton, Outcome, FormFooter, TextLink } from './AuthFields'

export default function ResetPasswordPage({ onNavigate }) {
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [success, setSuccess] = useState(false)

  useEffect(() => {}, [])

  async function handleSubmit(e) {
    e.preventDefault()
    setSubmitError('')
    if (password.length < 6) return setSubmitError('Use a password with at least 6 characters.')
    if (password !== confirmPassword) return setSubmitError('The two passwords do not match.')
    setLoading(true)
    try {
      await confirmNewPassword(password)
      setSuccess(true)
    } catch (err) {
      setSubmitError(formatAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  const goToSignIn = (label, primary = true) => (
    <button type="button" onClick={() => onNavigate('login')} className={`${primary ? 'btn-primary' : 'btn-secondary'} h-12 w-full text-[15px]`}>
      {label}
    </button>
  )
  if (success) {
    return (
      <Outcome icon={CheckCircle2} title="Password changed" actions={goToSignIn('Sign in with new password')}>
        Your new password works from now on.
      </Outcome>
    )
  }

  return (
    <div>
      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormError>{submitError}</FormError>
        <PasswordField
          id="reset-new-password"
          label="New password"
          icon={Lock}
          autoComplete="new-password"
          autoFocus
          placeholder="At least 6 characters"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          show={showPassword}
          onToggleShow={() => setShowPassword((v) => !v)}
        />
        <PasswordField
          id="reset-confirm-new-password"
          label="Confirm new password"
          icon={Lock}
          autoComplete="new-password"
          placeholder="Type it again"
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          show={showPassword}
        />
        <SubmitButton loading={loading} loadingLabel="Saving…">
          Save new password
        </SubmitButton>
      </form>
      <FormFooter>
        <TextLink onClick={() => onNavigate('login')}>Cancel</TextLink>
      </FormFooter>
    </div>
  )
}
