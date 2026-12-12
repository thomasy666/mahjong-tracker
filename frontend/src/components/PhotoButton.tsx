import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { btn } from '../lib/buttons'
import { Avatar } from './Avatar'
import { Modal } from './Modal'

interface PhotoButtonProps {
  name: string
  color: string
  avatarPath: string | null
}

/** A player's small picture; tapping a photo shows it large. */
export function PhotoButton({ name, color, avatarPath }: PhotoButtonProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const avatar = <Avatar name={name} color={color} avatarPath={avatarPath} size="sm" />
  if (!avatarPath) return avatar
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={t('viewPhoto', { name })}
        className="shrink-0 rounded-full hover:ring-2 ring-felt/40 transition-shadow"
      >
        {avatar}
      </button>
      {open && (
        <Modal title={name} onClose={() => setOpen(false)}>
          <img src={`/static/avatars/${avatarPath}`} alt={name} className="w-full max-h-[65vh] object-contain rounded-lg bg-stone-100" />
          <button type="button" onClick={() => setOpen(false)} className={`${btn.secondary} w-full mt-4`}>{t('close')}</button>
        </Modal>
      )}
    </>
  )
}
