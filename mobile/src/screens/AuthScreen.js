import React, { useState } from 'react'
import { View, ScrollView, KeyboardAvoidingView, Platform } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Eye, EyeOff, Sun, Moon, Mail, Lock, User, Phone, MailCheck, Check } from 'lucide-react-native'
import { useTheme, tint, radius } from '../ui/theme'
import { Txt, Input, Button, LinkButton, IconButton } from '../ui/kit'
import BrandMark from '../ui/BrandMark'
import { loginMobile, signupMobile, sendMobilePasswordReset } from '../supabaseConfig'

function friendlyError(err) {
  const msg = String(err?.message || '').toLowerCase()
  if (msg.includes('already registered') || msg.includes('already been registered')) return 'An account already exists with this email. Sign in instead.'
  if (msg.includes('invalid login credentials')) return 'Incorrect email or password. Please check and try again.'
  if (msg.includes('email not confirmed')) return 'Please confirm your email address from your inbox before signing in.'
  if (msg.includes('invalid email') || msg.includes('unable to validate email')) return 'Enter a valid email address.'
  if (msg.includes('rate limit') || msg.includes('too many requests')) return 'Too many attempts. Wait a few minutes and try again.'
  if (msg.includes('network') || msg.includes('failed to fetch')) return 'No internet connection. Connect and try again.'
  if (msg.includes('at least 6 characters')) return 'Use a password with at least 6 characters.'
  return err?.message || 'Something went wrong. Try again.'
}

// Same headings as the website's sign-in pages
const TITLES = {
  login: 'Welcome back',
  signup: 'Create your account',
  forgot: 'Reset your password',
  sent: 'Check your email'
}
const SUBTITLES = {
  login: "Sign in to see this month's money, spending and savings.",
  signup: 'Set what you have for the month and see what is left, every day.',
  forgot: 'Enter the email you signed up with and we will send you a link to set a new one.'
}

export default function AuthScreen() {
  const { c, scheme, setPref } = useTheme()
  const insets = useSafeAreaInsets()
  const [mode, setMode] = useState('login') // login | signup | forgot | sent
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const longEnough = password.length >= 6
  const matches = confirm.length > 0 && password === confirm

  function go(next) {
    setMode(next)
    setError('')
    setPassword('')
    setConfirm('')
    setShowPassword(false)
  }

  async function submit() {
    if (loading) return
    setError('')
    const mail = email.trim()
    if (mode === 'signup' && !name.trim()) return setError('Enter your name.')
    if (!/^\S+@\S+\.\S+$/.test(mail)) return setError('Enter a valid email address.')
    if (mode === 'forgot') {
      setLoading(true)
      try {
        await sendMobilePasswordReset(mail)
        setMode('sent')
      } catch (err) {
        setError(friendlyError(err))
      } finally {
        setLoading(false)
      }
      return
    }
    if (mode === 'login' && !password) return setError('Enter your password.')
    if (mode === 'signup') {
      if (!longEnough) return setError('Use a password with at least 6 characters.')
      if (password !== confirm) return setError('The two passwords do not match.')
    }
    setLoading(true)
    try {
      if (mode === 'login') await loginMobile(mail, password)
      else await signupMobile(mail, password, name.trim(), { phone: phone.trim() })
      // The app switches to the main screens through the auth listener
    } catch (err) {
      setError(friendlyError(err))
      setLoading(false)
    }
  }

  const eye = (
    <IconButton
      icon={showPassword ? EyeOff : Eye}
      label={showPassword ? 'Hide password' : 'Show password'}
      size={38}
      color={c.muted}
      onPress={() => setShowPassword((v) => !v)}
    />
  )

  const column = { maxWidth: 440, width: '100%', alignSelf: 'center' }

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.paper }}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 20, paddingTop: insets.top + 14, paddingBottom: insets.bottom + 20 }}
        keyboardShouldPersistTaps="handled"
      >
        {/* Brand and theme switch */}
        <View style={[column, { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ borderRadius: 9, borderWidth: scheme === 'dark' ? 1 : 0, borderColor: c.line }}>
              <BrandMark size={34} />
            </View>
            <Txt v="h3" style={{ fontSize: 17 }}>Portfolio CRM</Txt>
          </View>
          <IconButton
            icon={scheme === 'dark' ? Sun : Moon}
            label={scheme === 'dark' ? 'Use light theme' : 'Use dark theme'}
            color={c.muted}
            onPress={() => setPref(scheme === 'dark' ? 'light' : 'dark')}
          />
        </View>

        <View style={[column, { flex: 1, justifyContent: 'center', paddingVertical: 32 }]}>
          {mode === 'sent' ? (
            <View>
              <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: tint(c.leaf, 0.14), alignItems: 'center', justifyContent: 'center', marginBottom: 18 }}>
                <MailCheck size={26} color={c.leaf} strokeWidth={2.1} />
              </View>
              <Txt v="title" role="heading" style={{ fontSize: 28, lineHeight: 34 }}>{TITLES.sent}</Txt>
              <Txt v="body" color="muted" style={{ marginTop: 8, lineHeight: 22 }}>
                We sent a reset link to <Txt v="strong">{email.trim()}</Txt>. Open it to set a new password. If you do not see it, check your spam folder.
              </Txt>
              <Button label="Back to sign in" variant="secondary" onPress={() => go('login')} style={{ marginTop: 28 }} />
              <View style={{ alignItems: 'center', marginTop: 18 }}>
                <LinkButton label="Use a different email" onPress={() => go('forgot')} />
              </View>
            </View>
          ) : (
            <View>
              <Txt v="title" role="heading" style={{ fontSize: 28, lineHeight: 34 }}>{TITLES[mode]}</Txt>
              <Txt v="body" color="muted" style={{ marginTop: 8, lineHeight: 22 }}>{SUBTITLES[mode]}</Txt>

              {error ? (
                <View
                  role="alert"
                  style={{ marginTop: 22, backgroundColor: tint(c.brick, 0.1), borderWidth: 1, borderColor: tint(c.brick, 0.28), borderRadius: radius.md, paddingVertical: 12, paddingHorizontal: 14 }}
                >
                  <Txt v="small" color="brick" style={{ fontWeight: '700' }}>{error}</Txt>
                </View>
              ) : null}

              <View style={{ marginTop: 6 }}>
                {mode === 'signup' && (
                  <AuthField label="Full name" icon={User}>
                    <Input label="Full name" value={name} onChangeText={setName} placeholder="e.g. Vishnu J" autoCapitalize="words" textContentType="name" autoComplete="name" style={withIcon} />
                  </AuthField>
                )}

                <AuthField label={mode === 'forgot' ? 'Registered email address' : 'Email address'} icon={Mail}>
                  <Input
                    label={mode === 'forgot' ? 'Registered email address' : 'Email address'}
                    value={email}
                    onChangeText={setEmail}
                    placeholder="name@example.com"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="emailAddress"
                    autoComplete="email"
                    onSubmitEditing={mode === 'forgot' ? submit : undefined}
                    style={withIcon}
                  />
                </AuthField>

                {mode === 'signup' && (
                  <AuthField label="Phone number" icon={Phone} aside={<Txt v="small" color="faint">Optional</Txt>}>
                    <Input label="Phone number" value={phone} onChangeText={setPhone} placeholder="+91 98765 43210" keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" style={withIcon} />
                  </AuthField>
                )}

                {mode === 'login' && (
                  <AuthField label="Password" icon={Lock} aside={<LinkButton label="Forgot password?" onPress={() => go('forgot')} />} right={eye}>
                    <Input
                      label="Password"
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Your password"
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      textContentType="password"
                      autoComplete="current-password"
                      onSubmitEditing={submit}
                      style={withIconAndButton}
                    />
                  </AuthField>
                )}

                {mode === 'signup' && (
                  <>
                    <AuthField label="Create password" icon={Lock} right={eye}>
                      <Input
                        label="Create password"
                        value={password}
                        onChangeText={setPassword}
                        placeholder="At least 6 characters"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        textContentType="newPassword"
                        autoComplete="new-password"
                        style={withIconAndButton}
                      />
                    </AuthField>
                    <AuthField label="Confirm password" icon={Lock}>
                      <Input
                        label="Confirm password"
                        value={confirm}
                        onChangeText={setConfirm}
                        placeholder="Type it again"
                        secureTextEntry={!showPassword}
                        autoCapitalize="none"
                        autoCorrect={false}
                        textContentType="newPassword"
                        autoComplete="new-password"
                        onSubmitEditing={submit}
                        style={withIcon}
                      />
                    </AuthField>
                    {password.length > 0 && (
                      <View style={{ marginTop: 14, gap: 8 }} aria-live="polite">
                        <Requirement met={longEnough} label="At least 6 characters" />
                        <Requirement met={matches} label="Both passwords match" />
                      </View>
                    )}
                  </>
                )}
              </View>

              <Button
                label={
                  loading
                    ? { login: 'Signing in…', signup: 'Creating account…', forgot: 'Sending…' }[mode]
                    : { login: 'Sign in', signup: 'Create account', forgot: 'Send reset link' }[mode]
                }
                disabled={loading}
                onPress={submit}
                style={{ marginTop: 26 }}
              />

              {mode === 'signup' && (
                <Txt v="small" color="faint" style={{ textAlign: 'center', marginTop: 14 }}>
                  You can add your date of birth and more in Profile later.
                </Txt>
              )}
              {mode === 'forgot' && (
                <Button label="Back to sign in" variant="secondary" onPress={() => go('login')} style={{ marginTop: 12 }} />
              )}

              {mode !== 'forgot' && (
                <View style={{ marginTop: 26, paddingTop: 20, borderTopWidth: 1, borderTopColor: c.line, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
                  <Txt v="body" color="muted" style={{ fontSize: 14 }}>{mode === 'login' ? 'New here?' : 'Already have an account?'}</Txt>
                  <LinkButton label={mode === 'login' ? 'Create account' : 'Sign in'} onPress={() => go(mode === 'login' ? 'signup' : 'login')} />
                </View>
              )}
            </View>
          )}
        </View>

        <Txt v="small" color="faint" style={[column, { textAlign: 'center' }]}>
          Your records stay private to your account.
        </Txt>
      </ScrollView>
    </KeyboardAvoidingView>
  )
}

const withIcon = { paddingLeft: 44 }
const withIconAndButton = { paddingLeft: 44, paddingRight: 50 }

/** Label row (with an optional item on the right), then the input with a leading icon and an optional trailing button. */
function AuthField({ label, icon: Icon, aside, right, children }) {
  const { c } = useTheme()
  return (
    <View style={{ marginTop: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, minHeight: 20 }}>
        <Txt v="label">{label}</Txt>
        {aside || null}
      </View>
      <View>
        {children}
        <View pointerEvents="none" style={{ position: 'absolute', left: 14, top: 0, bottom: 0, justifyContent: 'center' }}>
          <Icon size={18} color={c.faint} strokeWidth={2} />
        </View>
        {right ? <View style={{ position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' }}>{right}</View> : null}
      </View>
    </View>
  )
}

function Requirement({ met, label }) {
  const { c } = useTheme()
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }} aria-label={`${label} ${met ? '(done)' : '(not yet)'}`}>
      <View style={{ width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: met ? tint(c.leaf, 0.16) : c.sunken }}>
        {met ? <Check size={12} color={c.leaf} strokeWidth={3} /> : null}
      </View>
      <Txt v="small" color={met ? 'leaf' : 'faint'} style={{ fontWeight: '700' }}>{label}</Txt>
    </View>
  )
}
