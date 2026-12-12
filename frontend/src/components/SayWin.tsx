import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Mic } from 'lucide-react'
import { aiApi, type WinGuess } from '../api/client'
import { getErrorMessage } from '../api/errors'
import { useAiEnabled } from '../lib/ai'
import { btn, inputClass } from '../lib/buttons'

/**
 * Say or type a win in one sentence; the result is filled in to check and
 * record. Speaking uses the microphone key of the device's own keyboard.
 * Sits inside the score form, so Enter is handled here instead of submitting it.
 */
export function SayWin({ onUnderstood }: { onUnderstood: (guess: WinGuess) => void }) {
  const { t } = useTranslation()
  const enabled = useAiEnabled()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const understand = useMutation({
    mutationFn: aiApi.understandWin,
    onSuccess: (guess) => { setOpen(false); setText(''); onUnderstood(guess) },
  })
  if (!enabled) return null

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={btn.ghost}>
        <Mic size={16} strokeWidth={1.5} aria-hidden="true" />{t('sayWin')}
      </button>
    )
  }

  const submit = () => { if (text.trim() && !understand.isPending) understand.mutate(text.trim()) }
  const close = () => { setOpen(false); understand.reset() }

  return (
    <div className="flex flex-wrap items-center gap-2 w-full">
      <input
        type="text"
        value={text}
        onChange={(e) => { setText(e.target.value); if (understand.isError) understand.reset() }}
        onKeyDown={(e) => {
          // Enter also confirms a word while typing Chinese; that one is not ours.
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') { e.preventDefault(); submit() }
          if (e.key === 'Escape') close()
        }}
        placeholder={t('sayWinExample')}
        aria-label={t('sayWin')}
        maxLength={500}
        autoFocus
        className={`${inputClass} !w-auto min-w-0 flex-1 basis-64`}
      />
      <button type="button" onClick={submit} disabled={!text.trim() || understand.isPending} className={btn.secondary}>
        {t(understand.isPending ? 'thinking' : 'fillIn')}
      </button>
      <button type="button" onClick={close} className={btn.ghost}>{t('cancel')}</button>
      {understand.isError && (
        <p role="alert" className="w-full text-sm text-danger">{getErrorMessage(understand.error, t('aiError'))}</p>
      )}
    </div>
  )
}
