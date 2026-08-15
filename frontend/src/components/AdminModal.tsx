import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { adminApi } from '../api/client'
import { Modal } from './Modal'

interface Props {
  onVerified: () => void
  onClose: () => void
}

export function AdminModal({ onVerified, onClose }: Props) {
  const { t } = useTranslation()
  const [code, setCode] = useState('')
  const [error, setError] = useState(false)

  const mutation = useMutation({
    mutationFn: () => adminApi.verify(code),
    onSuccess: () => onVerified(),
    onError: () => setError(true),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!code || mutation.isPending) return
    setError(false)
    mutation.mutate()
  }

  return (
    <Modal title={t('adminVerification')} onClose={onClose} locked={mutation.isPending}>
      <form onSubmit={handleSubmit}>
        <input
          type="password"
          value={code}
          onChange={(e) => { setCode(e.target.value); setError(false) }}
          placeholder={t('enterAdminCode')}
          className="w-full border rounded px-3 py-2 mb-2"
          autoFocus
        />
        {error && <p className="text-red-500 text-sm mb-2">{t('invalidCode')}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 bg-gray-200 rounded">
            {t('cancel')}
          </button>
          <button
            type="submit"
            disabled={!code || mutation.isPending}
            className="px-4 py-2 bg-[#1C1C1E] text-white rounded-lg hover:opacity-90 disabled:opacity-50"
          >
            {t('verify')}
          </button>
        </div>
      </form>
    </Modal>
  )
}
