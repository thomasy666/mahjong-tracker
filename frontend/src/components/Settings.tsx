import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi, adminApi } from '../api/client'
import { AdminModal } from './AdminModal'
import { Modal } from './Modal'
import { InlineFeedback } from './InlineFeedback'
import { adminErrorMessage, getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { KeyRound, RotateCcw } from 'lucide-react'
import { Segmented } from './Segmented'
import { useTheme, type ThemePref } from '../lib/theme'
import { HouseRules } from './HouseRules'
import { usePref } from '../lib/prefs'
import { wakeLockSupported } from '../hooks/useWakeLock'

const MIN_CODE_LENGTH = 4

type Tab = 'rules' | 'app' | 'admin'

export function SettingsContent({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation()
  const queryClient = useQueryClient()
  const [theme, setTheme] = useTheme()
  const [reactions, setReactions] = usePref('reactions')
  const [keepAwake, setKeepAwake] = usePref('keepAwake')
  const [tab, setTab] = useState<Tab>('rules')
  const [showResetModal, setShowResetModal] = useState(false)
  const [showChangeCodeModal, setShowChangeCodeModal] = useState(false)
  const [oldCode, setOldCode] = useState('')
  const [newCode, setNewCode] = useState('')
  const [codeError, setCodeError] = useState('')
  const [codeSuccess, setCodeSuccess] = useState(false)
  const [resetError, setResetError] = useState<string | null>(null)

  const resetMutation = useMutation({
    mutationFn: (code: string) => gameApi.reset(code),
    onSuccess: () => {
      invalidateGameData(queryClient)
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
    onError: (err) => setCodeError(adminErrorMessage(err, t)),
  })

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!oldCode || !newCode || changeCodeMutation.isPending) return
    if (newCode.length < MIN_CODE_LENGTH) {
      setCodeError(t('codeTooShort', { count: MIN_CODE_LENGTH }))
      return
    }
    setCodeError('')
    changeCodeMutation.mutate()
  }

  return (
    <>
      <div className="mb-5">
        <Segmented<Tab>
          label={t('settings')}
          large
          value={tab}
          onChange={setTab}
          options={[
            { value: 'rules', label: t('houseRules') },
            { value: 'app', label: t('appTab') },
            { value: 'admin', label: t('admin') },
          ]}
        />
      </div>

      {/* Stays mounted, so looking at another tab keeps unsaved rules. */}
      <div hidden={tab !== 'rules'}>
        <HouseRules />
      </div>

      {tab === 'app' && (
        <>
          <div className="flex items-center justify-between gap-3 min-h-14">
            <span className="text-sm text-stone-900">{t('theme')}</span>
            <Segmented<ThemePref>
              label={t('theme')}
              large
              value={theme}
              onChange={setTheme}
              options={[
                { value: 'system', label: t('themeSystem') },
                { value: 'light', label: t('themeLight') },
                { value: 'dark', label: t('themeDark') },
              ]}
            />
          </div>
          <div className="flex items-center justify-between gap-3 min-h-14">
            <span className="text-sm text-stone-900">{t('language')}</span>
            <Segmented<'en' | 'zh'>
              label={t('language')}
              large
              value={i18n.language === 'zh' ? 'zh' : 'en'}
              onChange={(lang) => {
                i18n.changeLanguage(lang)
                localStorage.setItem('lang', lang)
              }}
              options={[{ value: 'en', label: 'English' }, { value: 'zh', label: '中文' }]}
            />
          </div>
          <div className="flex items-center justify-between gap-3 min-h-14">
            <span className="text-sm text-stone-900">{t('reactions')}</span>
            <Segmented<'on' | 'off'>
              label={t('reactions')}
              large
              value={reactions}
              onChange={setReactions}
              options={[{ value: 'on', label: t('on') }, { value: 'off', label: t('off') }]}
            />
          </div>
          {wakeLockSupported() && (
            <div className="flex items-center justify-between gap-3 min-h-14">
              <span className="text-sm text-stone-900">{t('keepAwake')}</span>
              <Segmented<'on' | 'off'>
                label={t('keepAwake')}
                large
                value={keepAwake}
                onChange={setKeepAwake}
                options={[{ value: 'on', label: t('on') }, { value: 'off', label: t('off') }]}
              />
            </div>
          )}
        </>
      )}

      {tab === 'admin' && (
        <div className="space-y-1 -mx-3">
          <button
            onClick={() => setShowChangeCodeModal(true)}
            className="w-full flex items-center gap-3 h-12 px-3 text-left text-sm text-stone-900 rounded-lg hover:bg-stone-100 transition-colors"
          >
            <KeyRound size={16} strokeWidth={1.5} aria-hidden="true" className="text-stone-500" />{t('changeAdminCode')}
          </button>
          <button
            onClick={() => { setShowResetModal(true); setResetError(null) }}
            className="w-full flex items-center gap-3 h-12 px-3 text-left text-sm text-danger rounded-lg hover:bg-red-50 transition-colors"
          >
            <RotateCcw size={16} strokeWidth={1.5} aria-hidden="true" />{t('resetGame')}
          </button>
        </div>
      )}

      <InlineFeedback message={resetError} tone="error" />

      {showResetModal && (
        <AdminModal
          description={t('confirmReset')}
          confirmLabel={t('resetGame')}
          danger
          onVerified={(code) => resetMutation.mutate(code)}
          onClose={() => setShowResetModal(false)}
        />
      )}

      {showChangeCodeModal && (
        <Modal title={t('changeAdminCode')} onClose={() => { setShowChangeCodeModal(false); setCodeSuccess(false) }} locked={changeCodeMutation.isPending}>
          {codeSuccess ? (
            <p className="text-up text-center py-4">{t('codeChanged')}</p>
          ) : (
            <form onSubmit={handleCodeSubmit}>
              <input
                type="password"
                value={oldCode}
                onChange={(e) => { setOldCode(e.target.value); setCodeError('') }}
                placeholder={t('currentCode')}
                aria-label={t('currentCode')}
                className={`${inputClass} mb-2`}
                autoFocus
              />
              <input
                type="password"
                value={newCode}
                onChange={(e) => { setNewCode(e.target.value); setCodeError('') }}
                placeholder={t('newCode')}
                aria-label={t('newCode')}
                className={`${inputClass} mb-2`}
              />
              {codeError && <p role="alert" className="text-danger text-sm mb-2">{codeError}</p>}
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => { setShowChangeCodeModal(false); setCodeSuccess(false) }} className={btn.secondary}>
                  {t('cancel')}
                </button>
                <button
                  type="submit"
                  disabled={!oldCode || !newCode || changeCodeMutation.isPending}
                  className={btn.primary}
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
