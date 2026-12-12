import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { adminApi } from '../api/client'
import { adminErrorMessage } from '../api/errors'
import { btn, inputClass } from '../lib/buttons'
import { Modal } from './Modal'

interface Props {
  /** Called with the verified code, so the caller can send it with the protected request. */
  onVerified: (code: string) => void
  onClose: () => void
  /** Optional explanation of what is about to happen (e.g. a destructive warning). */
  description?: string
  /** Label for the confirm button; defaults to "Verify". */
  confirmLabel?: string
  danger?: boolean
}

export function AdminModal({ onVerified, onClose, description, confirmLabel, danger = false }: Props) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [error, setError] = useState<string | null>(null)

  const mutation = useMutation({
    mutationFn: () => adminApi.verify(code),
    onSuccess: () => onVerified(code),
    onError: (err) => setError(adminErrorMessage(err, t)),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!code || mutation.isPending) return
    setError(null)
    mutation.mutate()
  }

  return (
    <Modal title={t('adminVerification')} onClose={onClose} locked={mutation.isPending}>
      <form onSubmit={handleSubmit}>
        {description && <p className="text-sm text-stone-600 mb-3">{description}</p>}
        <input
          type="password"
          value={code}
          onChange={(e) => { setCode(e.target.value); setError(null) }}
          placeholder={t('enterAdminCode')}
          aria-label={t('enterAdminCode')}
          className={`${inputClass} mb-2`}
          autoComplete="off"
          autoFocus
        />
        {error && <p role="alert" className="text-danger text-sm mb-2">{error}</p>}
        <div className="flex gap-2 justify-end mt-2">
          <button type="button" onClick={onClose} className={btn.secondary}>
            {t('cancel')}
          </button>
          <button type="submit" disabled={!code || mutation.isPending} className={danger ? btn.danger : btn.primary}>
            {confirmLabel ?? t('verify')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
