import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { peopleApi, type Person } from '../api/client'
import { adminErrorMessage, getErrorMessage } from '../api/errors'
import { btn, inputClass } from '../lib/buttons'
import { PALETTE } from '../lib/palette'
import { invalidateGameData } from '../lib/queries'
import { Avatar } from './Avatar'
import { Modal } from './Modal'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024

/** Edit or delete one person, for every session. Photo changes save right away. */
export function PersonEditor({ person, onClose }: { person: Person; onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const fileInput = useRef<HTMLInputElement>(null)
  const [name, setName] = useState(person.name)
  const [color, setColor] = useState(person.color)
  const [deleting, setDeleting] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const refresh = () => { invalidateGameData(queryClient); setError(null) }
  const done = () => { refresh(); onClose() }

  const save = useMutation({
    mutationFn: () => peopleApi.update(person.id, { name: name.trim(), color }),
    onSuccess: done,
    onError: (err) => setError(getErrorMessage(err, t('saveError'))),
  })
  const photo = useMutation({
    mutationFn: (file: File | null) => (file ? peopleApi.uploadAvatar(person.id, file) : peopleApi.removeAvatar(person.id)),
    onSuccess: refresh,
    onError: (err) => setError(getErrorMessage(err, t('uploadError'))),
  })
  const remove = useMutation({
    mutationFn: () => peopleApi.delete(person.id, code || undefined),
    onSuccess: done,
    onError: (err) => setError(adminErrorMessage(err, t)),
  })
  const pending = save.isPending || photo.isPending || remove.isPending

  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file later
    if (!file) return
    if (file.size > MAX_AVATAR_BYTES) setError(t('avatarTooLarge'))
    else photo.mutate(file)
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (pending) return
    if (deleting) {
      if (code || person.rounds === 0) remove.mutate()
    } else if (name.trim()) save.mutate()
  }

  if (deleting) {
    return (
      <Modal title={t('deletePerson', { name: person.name })} onClose={onClose} locked={pending}>
        <form onSubmit={submit}>
          <p className="mb-3 text-sm text-stone-600">{t(person.rounds > 0 ? 'deletePersonWithRounds' : 'deletePersonNoRounds')}</p>
          {person.rounds > 0 && (
            <input
              type="password"
              value={code}
              onChange={(e) => { setCode(e.target.value); setError(null) }}
              placeholder={t('enterAdminCode')}
              aria-label={t('enterAdminCode')}
              autoComplete="off"
              autoFocus
              className={inputClass}
            />
          )}
          {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
          <div className="flex justify-end gap-2 mt-4">
            <button type="button" onClick={() => { setDeleting(false); setError(null) }} disabled={pending} className={btn.secondary}>{t('cancel')}</button>
            <button type="submit" disabled={pending || (person.rounds > 0 && !code)} className={btn.danger}>{t('delete')}</button>
          </div>
        </form>
      </Modal>
    )
  }

  return (
    <Modal title={t('editPerson')} onClose={onClose} locked={pending}>
      <form onSubmit={submit}>
        <div className="flex items-center gap-4">
          <Avatar name={name || person.name} color={color} avatarPath={person.avatar_path} size="xl" />
          <div className="flex flex-col items-start gap-2">
            <input ref={fileInput} type="file" accept="image/png,image/jpeg,image/gif,image/webp" onChange={pickFile} aria-label={t('photo')} className="hidden" />
            <button type="button" onClick={() => fileInput.current?.click()} disabled={pending} className={btn.secondary}>
              {t(person.avatar_path ? 'changePhoto' : 'addPhoto')}
            </button>
            {person.avatar_path && (
              <button type="button" onClick={() => photo.mutate(null)} disabled={pending} className={btn.ghost}>{t('removePhoto')}</button>
            )}
          </div>
        </div>
        <label className="block mt-4">
          <span className="block mb-1 text-sm text-stone-600">{t('name')}</span>
          <input type="text" value={name} onChange={(e) => { setName(e.target.value); setError(null) }} maxLength={100} className={inputClass} />
        </label>
        <div role="radiogroup" aria-label={t('color')} className="mt-4">
          <p className="mb-2 text-sm text-stone-600">{t('color')}</p>
          <div className="flex flex-wrap gap-2">
            {(PALETTE.includes(person.color) ? PALETTE : [person.color, ...PALETTE]).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={c}
                onClick={() => setColor(c)}
                style={{ backgroundColor: c }}
                className={`w-8 h-8 rounded-full transition-shadow ${color === c ? 'ring-2 ring-offset-2 ring-stone-900 ring-offset-white' : ''}`}
              />
            ))}
          </div>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-danger">{error}</p>}
        <div className="flex items-center gap-2 mt-6">
          <button type="button" onClick={() => { setDeleting(true); setError(null) }} disabled={pending} className={`${btn.ghost} -ml-2 mr-auto hover:text-danger`}>{t('delete')}</button>
          <button type="button" onClick={onClose} disabled={pending} className={btn.secondary}>{t('cancel')}</button>
          <button type="submit" disabled={!name.trim() || pending} className={btn.primary}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  )
}
