import { useEffect, useRef, useState } from 'react'
import { Camera } from 'lucide-react'
import { Sheet, Field, TextInput, SelectInput, Button, Avatar } from '../ui/primitives'
import { isValidDateString } from '../utils/portfolioSync'

/** Shrinks a photo to a small square JPEG so it fits comfortably in the synced document. */
function resizePhoto(file, size = 192) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    const url = URL.createObjectURL(file)
    img.onload = () => {
      const canvas = document.createElement('canvas')
      canvas.width = size
      canvas.height = size
      const side = Math.min(img.width, img.height)
      canvas.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
      URL.revokeObjectURL(url)
      resolve(canvas.toDataURL('image/jpeg', 0.82))
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('This image could not be opened.'))
    }
    img.src = url
  })
}

export default function ProfileSheet({ open, profile, email, onClose, onSave }) {
  const [form, setForm] = useState({})
  const [errors, setErrors] = useState({})
  const fileRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setForm({ name: profile?.name || '', phone: profile?.phone || '', dob: profile?.dob || '', gender: profile?.gender || '', avatar: profile?.avatar || '' })
    setErrors({})
  }, [open])

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function onPhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setErrors((x) => ({ ...x, avatar: 'Choose an image file.' }))
      return
    }
    try {
      const avatar = await resizePhoto(file)
      setForm((f) => ({ ...f, avatar }))
      setErrors((x) => ({ ...x, avatar: undefined }))
    } catch (err) {
      setErrors((x) => ({ ...x, avatar: err.message }))
    }
  }

  function submit(e) {
    e?.preventDefault()
    const next = {}
    if (!form.name.trim()) next.name = 'Enter your name.'
    if (form.phone && !/^[+\d][\d\s-]{6,16}$/.test(form.phone.trim())) next.phone = 'Enter a valid phone number.'
    if (form.dob && !isValidDateString(form.dob)) next.dob = 'Pick a valid date.'
    setErrors(next)
    if (Object.keys(next).length) return
    onSave({ name: form.name.trim(), phone: form.phone.trim(), dob: form.dob, gender: form.gender, avatar: form.avatar })
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Edit profile"
      footer={
        <Button type="submit" form="profile-form" block>
          Save profile
        </Button>
      }
    >
      <form id="profile-form" onSubmit={submit} className="space-y-4 pt-1" noValidate>
        <div className="flex items-center gap-4">
          <Avatar src={form.avatar} name={form.name || email} size={64} />
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" icon={Camera} onClick={() => fileRef.current?.click()}>
              {form.avatar ? 'Change photo' : 'Add photo'}
            </Button>
            {form.avatar && (
              <Button size="sm" variant="ghost" onClick={() => setForm((f) => ({ ...f, avatar: '' }))}>
                Remove
              </Button>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onPhoto} />
          </div>
        </div>
        {errors.avatar && <p className="text-[13px] font-semibold text-brick">{errors.avatar}</p>}
        <Field label="Name" htmlFor="p-name" error={errors.name}>
          <TextInput id="p-name" value={form.name || ''} onChange={set('name')} autoComplete="name" maxLength={60} invalid={Boolean(errors.name)} data-autofocus />
        </Field>
        <Field label="Email" hint="Used to sign in. It cannot be changed here.">
          <TextInput value={email || ''} disabled readOnly className="opacity-70" />
        </Field>
        <Field label="Phone" htmlFor="p-phone" optional error={errors.phone}>
          <TextInput id="p-phone" type="tel" value={form.phone || ''} onChange={set('phone')} autoComplete="tel" placeholder="+91 98765 43210" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date of birth" htmlFor="p-dob" optional error={errors.dob}>
            <TextInput id="p-dob" type="date" value={form.dob || ''} onChange={set('dob')} />
          </Field>
          <Field label="Gender" htmlFor="p-gender" optional>
            <SelectInput id="p-gender" value={form.gender || ''} onChange={set('gender')}>
              <option value="">Prefer not to say</option>
              <option>Male</option>
              <option>Female</option>
              <option>Other</option>
            </SelectInput>
          </Field>
        </div>
        <button type="submit" className="hidden" aria-hidden="true" tabIndex={-1} />
      </form>
    </Sheet>
  )
}
