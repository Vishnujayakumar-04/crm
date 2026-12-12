import { useState, useEffect } from 'react'
import AuthLayout from './auth/AuthLayout'
import LoginPage from './auth/LoginPage'
import SignupPage from './auth/SignupPage'
import ForgotPasswordPage from './auth/ForgotPasswordPage'
import ResetPasswordPage from './auth/ResetPasswordPage'

export default function AuthGate({ onUnlock, theme, onToggleTheme }) {
  const [page, setPage] = useState('login')
  const [oobCode, setOobCode] = useState('')

  // Inspect URL hash for Supabase password recovery redirect
  useEffect(() => {
    try {
      const hash = window.location.hash || ''
      if (hash.includes('type=recovery')) {
        setPage('reset-password')
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, [])

  const pageHeaders = {
    login: {
      title: 'Welcome back',
      subtitle: 'Sign in to see this month\'s money, spending and savings.'
    },
    signup: {
      title: 'Create your account',
      subtitle: 'Set what you have for the month and see what is left, every day.'
    },
    'forgot-password': {
      title: 'Reset your password',
      subtitle: 'Enter the email you signed up with and we will send you a link to set a new one.'
    },
    'reset-password': {
      title: 'Set a new password',
      subtitle: 'Choose a password with at least 6 characters.'
    }
  }

  const currentHeader = pageHeaders[page] || pageHeaders.login

  return (
    <AuthLayout
      theme={theme}
      onToggleTheme={onToggleTheme}
      title={currentHeader.title}
      subtitle={currentHeader.subtitle}
    >
      {page === 'login' && (
        <LoginPage
          onNavigate={setPage}
          onLoginSuccess={onUnlock}
        />
      )}

      {page === 'signup' && (
        <SignupPage
          onNavigate={setPage}
          onSignupSuccess={onUnlock}
        />
      )}

      {page === 'forgot-password' && (
        <ForgotPasswordPage
          onNavigate={setPage}
        />
      )}

      {page === 'reset-password' && (
        <ResetPasswordPage
          oobCode={oobCode}
          onNavigate={setPage}
        />
      )}
    </AuthLayout>
  )
}