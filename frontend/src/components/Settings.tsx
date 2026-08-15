import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi, adminApi } from '../api/client'
import { AdminModal } from './AdminModal'
import { Modal } from './Modal'
import { InlineFeedback } from './InlineFeedback'
import { getErrorMessage } from '../api/errors'

export function SettingsContent({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [showResetModal, setShowResetModal] = useState(false)
  const [showChangeCodeModal, setShowChangeCodeModal] = useState(false)
  const [oldCode, setOldCode] = useState('')
  const [newCode, setNewCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [codeSuccess, setCodeSuccess] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)

  const resetMutation = useMutation({
    mutationFn: () => gameApi.reset(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['standings'] })
      queryClient.invalidateQueries({ queryKey: ['rounds'] })
      queryClient.invalidateQueries({ queryKey: ['statistics'] })
      setShowResetModal(false)
      setResetError(null)
      onClose()
    },
    onError: (err) => setResetError(getErrorMessage(err, t('saveError'))),
  })

  const changeCodeMutation = useMutation({
    mutationFn: () => adminApi.changeCode(oldCode, newCode),
    onSuccess: () => {
      setCodeSuccess(true)
      setOldCode('')
      setNewCode('')
    },
    onError: () => setCodeError(t('invalidCode')),
  })

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!oldCode || !newCode || changeCodeMutation.isPending) return
    setCodeError('')
    changeCodeMutation.mutate()
  }

  return (
    <>
      {/* Language (primary home for the toggle on mobile) */}
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-gray-600">{t('language')}</span>
        <button
          onClick={() => {
            const newLang = i18n.language === 'en' ? 'zh' : 'en'
            i18n.changeLanguage(newLang)
            localStorage.setItem('lang', newLang)
          }}
          className="px-3 py-1 bg-white border border-[#E5E5EA] rounded-lg hover:bg-gray-50 text-sm"
          aria-label={t('language')}
        >
          {i18n.language === 'en' ? '中文' : 'EN'}
        </button>
      </div>

      <div className="space-y-2">
        <button
          onClick={() => { setShowResetModal(true); setResetError(null) }}
          className="w-full px-3 py-2 text-left text-sm bg-red-50 text-red-700 rounded hover:bg-red-100"
        >
          🔄 {t('resetGame')}
        </button>
        <button
          onClick={() => setShowChangeCodeModal(true)}
          className="w-full px-3 py-2 text-left text-sm bg-gray-50 text-gray-700 rounded hover:bg-gray-100"
        >
          🔑 {t('changeAdminCode')}
        </button>
      </div>

      <InlineFeedback message={resetError} tone="error" />

      {showResetModal && (
        <AdminModal onVerified={() => resetMutation.mutate()} onClose={() => setShowResetModal(false)} />
      )}

      {showChangeCodeModal && (
        <Modal title={t('changeAdminCode')} onClose={() => { setShowChangeCodeModal(false); setCodeSuccess(false) }} locked={changeCodeMutation.isPending}>
          {codeSuccess ? (
            <p className="text-green-600 text-center py-4">✓ {t('codeChanged')}</p>
          ) : (
            <form onSubmit={handleCodeSubmit}>
              <input
                type="password"
                value={oldCode}
                onChange={(e) => { setOldCode(e.target.value); setCodeError('') }}
                placeholder={t('currentCode')}
                className="w-full border rounded px-3 py-2 mb-2"
                autoFocus
              />
              <input
                type="password"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder={t('newCode')}
                className="w-full border rounded px-3 py-2 mb-2"
              />
              {codeError && <p className="text-red-500 text-sm mb-2">{codeError}</p>}
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => { setShowChangeCodeModal(false); setCodeSuccess(false) }} className="px-4 py-2 bg-gray-200 rounded">
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!oldCode || !newCode || changeCodeMutation.isPending}
                  className="px-4 py-2 bg-[#1C1C1E] text-white rounded-lg hover:opacity-90 disabled:opacity-50"
                >
                  {t('save')}
                </button>
              </div>
            </form>
          )}
        </Modal>
      )}
    </>
  )
}
