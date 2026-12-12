import React, { useEffect, useState } from 'react'
import { View } from 'react-native'
import { Sheet, Field, Input, Button, Chip, Avatar, Txt } from '../ui/kit'
import { isValidDateString } from '../utils/portfolioSync'

const GENDERS = ['Male', 'Female', 'Other']

/** 'YYYY-MM-DD' <-> 'DD-MM-YYYY' (people type dates day first) */
const toDisplay = (iso) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso.split('-').reverse().join('-') : '')
function toIso(text) {
  const m = String(text || '').trim().match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  if (!m) return null
  return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
}

export default function ProfileSheet({ open, profile, email, onClose, onSave }) {
  const [form, setForm] = useState({})
  const [errors, setErrors] = useState({})

  useEffect(() => {
    if (!open) return
    setForm({ name: profile?.name || '', phone: profile?.phone || '', dob: toDisplay(profile?.dob), gender: profile?.gender || '' })
    setErrors({})
  }, [open])

  const set = (k) => (v) => setForm((f) => ({ ...f, [k]: v }))

  function submit() {
    const next = {}
    const dob = form.dob ? toIso(form.dob) : ''
    if (!String(form.name || '').trim()) next.name = 'Enter your name.'
    if (form.phone && !/^[+\d][\d\s-]{6,16}$/.test(form.phone.trim())) next.phone = 'Enter a valid phone number.'
    if (form.dob && !(dob && isValidDateString(dob))) next.dob = 'Use the format DD-MM-YYYY, e.g. 15-06-1995.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave({ name: form.name.trim(), phone: form.phone.trim(), dob: dob || '', gender: form.gender, avatar: profile?.avatar || '' })
    onClose()
  }

  return (
    <Sheet visible={open} onClose={onClose} title="Edit profile" footer={<Button block label="Save profile" onPress={submit} />}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 14 }}>
        <Avatar uri={profile?.avatar} name={form.name} size={56} />
        <Txt v="small" color="muted" style={{ flex: 1 }}>
          Change your photo from the website or the desktop app. It shows here automatically.
        </Txt>
      </View>
      <Field label="Name" error={errors.name}>
        <Input label="Name" value={form.name || ''} onChangeText={set('name')} maxLength={60} invalid={Boolean(errors.name)} />
      </Field>
      <Field label="Email" hint="Used to sign in. It cannot be changed here.">
        <Input label="Email" value={email || ''} editable={false} style={{ opacity: 0.6 }} />
      </Field>
      <Field label="Phone" optional error={errors.phone}>
        <Input label="Phone" value={form.phone || ''} onChangeText={set('phone')} keyboardType="phone-pad" placeholder="+91 98765 43210" invalid={Boolean(errors.phone)} />
      </Field>
      <Field label="Date of birth" optional error={errors.dob}>
        <Input label="Date of birth" value={form.dob || ''} onChangeText={set('dob')} keyboardType="numbers-and-punctuation" placeholder="DD-MM-YYYY" maxLength={10} invalid={Boolean(errors.dob)} />
      </Field>
      <Field label="Gender" optional>
        <View role="radiogroup" aria-label="Gender" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {GENDERS.map((g) => (
            <Chip key={g} label={g} selected={form.gender === g} onPress={() => set('gender')(form.gender === g ? '' : g)} />
          ))}
        </View>
      </Field>
    </Sheet>
  )
}
