import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { aiApi } from '../api/client'
import { getErrorMessage } from '../api/errors'
import { useAiEnabled } from '../lib/ai'
import { btn, inputClass } from '../lib/buttons'

/** A recap of the night, and free questions about the scores. */
export function AskStats() {
  const { t, i18n } = useTranslation()
  const enabled = useAiEnabled()
  const [question, setQuestion] = useState('')
  const recap = useMutation({
    mutationFn: (again: boolean) => aiApi.recap(i18n.language === 'zh' ? 'zh' : 'en', again),
  })
  const ask = useMutation({ mutationFn: aiApi.ask })
  if (!enabled) return null

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (question.trim() && !ask.isPending) ask.mutate(question.trim())
  }

  return (
    <section className="pb-6 border-b border-stone-900/[0.08] space-y-3">
      <form onSubmit={submit} className="flex gap-2">
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={t('askExample')}
          aria-label={t('askLabel')}
          maxLength={500}
          className={inputClass}
        />
        <button type="submit" disabled={!question.trim() || ask.isPending} className={btn.primary}>{t('ask')}</button>
      </form>
      <Answer pending={ask.isPending} error={ask.error} text={ask.data} about={ask.variables} />
      <button type="button" onClick={() => recap.mutate(!!recap.data)} disabled={recap.isPending} className={btn.secondary}>
        {t(recap.data ? 'recapAgain' : 'recap')}
      </button>
      <Answer pending={recap.isPending} error={recap.error} text={recap.data} />
    </section>
  )
}

interface AnswerProps {
  pending: boolean
  error: unknown
  text?: string
  /** The question, shown above its answer. */
  about?: string
}

function Answer({ pending, error, text, about }: AnswerProps) {
  const { t } = useTranslation()
  return (
    <div role="status" aria-live="polite" className="text-sm">
      {pending && <p className="text-stone-500">{t('thinking')}</p>}
      {!pending && !!error && <p className="text-danger">{getErrorMessage(error, t('aiError'))}</p>}
      {!pending && !error && text && (
        <div className="rounded-lg bg-stone-50 border border-stone-900/[0.08] px-4 py-3">
          {about && <p className="mb-1 text-xs text-stone-500">{about}</p>}
          <p className="whitespace-pre-line leading-relaxed text-stone-900">{text}</p>
        </div>
      )}
    </div>
  )
}
