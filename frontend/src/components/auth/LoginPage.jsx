import { useState } from 'react'
import { Lock, Mail } from 'lucide-react'
import { loginWithEmail, formatAuthError, isSupabaseConfigured } from '../../utils/supabase'
import FirebaseConfigAlert from './FirebaseConfigAlert'
import { TextField, PasswordField, FormError, SubmitButton, TextLink, FormFooter } from './AuthFields'

export default function LoginPage({ onNavigate, onLoginSuccess }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!email.trim() || !password) {
      setError('Enter your email address and password.')
      return
    }
    setLoading(true)
    try {
      const user = await loginWithEmail(email, password, rememberMe)
      onLoginSuccess?.(user)
    } catch (err) {
      setError(formatAuthError(err))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div>
      {!isSupabaseConfigured() && <FirebaseConfigAlert />}

      <form onSubmit={handleSubmit} className="space-y-5" noValidate>
        <FormError>{error}</FormError>

        <TextField
          id="login-email-address"
          label="Email address"
          icon={Mail}
          type="email"
          autoComplete="email"
          autoFocus
          placeholder="name@example.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />

        <PasswordField
          id="login-password"
          label="Password"
          icon={Lock}
          autoComplete="current-password"
          placeholder="Your password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          show={showPassword}
          onToggleShow={() => setShowPassword((v) => !v)}
          labelAside={<TextLink className="text-sm" onClick={() => onNavigate('forgot-password')}>Forgot password?</TextLink>}
        />

        <label className="flex w-fit cursor-pointer items-center gap-2.5 text-sm font-semibold text-muted">
          <input
            type="checkbox"
            checked={rememberMe}
            onChange={(e) => setRememberMe(e.target.checked)}
            className="h-[18px] w-[18px] cursor-pointer rounded"
            style={{ accentColor: 'rgb(var(--brand))' }}
          />
          Keep me signed in on this device
        </label>

        <SubmitButton loading={loading} loadingLabel="Signing in…">
          Sign in
        </SubmitButton>
      </form>

      <FormFooter>
        New here? <TextLink onClick={() => onNavigate('signup')}>Create account</TextLink>
      </FormFooter>
    </div>
  )
}
