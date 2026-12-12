import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { ArrowUp, MessageCircle, X } from 'lucide-react'
import { aiApi, ApiMessage, gameApi, type ChatMessage } from '../api/client'
import { useAiEnabled } from '../lib/ai'
import { btn, inputClass } from '../lib/buttons'
import { useKeyboardInset } from '../hooks/useKeyboardInset'

interface Turn {
  question: string
  answer: string
  recap: boolean
  state: 'writing' | 'done' | 'failed'
  error?: string
}

/** Earlier questions sent along, so "and Ann?" makes sense. */
const REMEMBERED = 5

/** Questions about the scores, from a button in the corner of every screen. */
export function AskChat() {
  const { t, i18n } = useTranslation()
  const enabled = useAiEnabled()
  const { data: standings } = useQuery({ queryKey: ['standings'], queryFn: gameApi.standings, enabled })
  const [open, setOpen] = useState(false)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const openerRef = useRef<HTMLButtonElement>(null)
  const keyboard = useKeyboardInset()
  const busy = turns.at(-1)?.state === 'writing'

  // Follow the answer while it grows.
  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight
  }, [turns, open])

  useEffect(() => {
    if (!open) return
    // With a finger, opening should not pop up the keyboard over the questions to tap.
    if (window.matchMedia?.('(pointer: fine)').matches) inputRef.current?.focus()
  }, [open])

  if (!enabled) return null

  const close = () => {
    setOpen(false)
    // The button comes back once the panel is gone.
    setTimeout(() => openerRef.current?.focus())
  }

  const ask = async (question: string, recap = false) => {
    if (busy || !question) return
    const earlier = turns.filter((turn) => turn.state === 'done').slice(-REMEMBERED)
    const patch = (change: Partial<Turn>) => setTurns((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...change }])
    setTurns((all) => [...all, { question, answer: '', recap, state: 'writing' }])
    setText('')
    try {
      const onText = (answer: string) => patch({ answer })
      if (recap) {
        await aiApi.recap(i18n.language === 'zh' ? 'zh' : 'en', turns.some((turn) => turn.recap && turn.state === 'done'), onText)
      } else {
        const messages: ChatMessage[] = earlier.flatMap((turn) => [
          { role: 'user', content: turn.question }, { role: 'assistant', content: turn.answer },
        ])
        await aiApi.ask([...messages, { role: 'user', content: question }], onText)
      }
      patch({ state: 'done' })
    } catch (e) {
      patch({ state: 'failed', error: (e instanceof ApiMessage && e.message) || t('aiError') })
    }
  }

  const last = standings?.filter((s) => !s.removed).at(-1)
  const ideas = [
    { text: t('idea.recap'), recap: true },
    { text: t('idea.streak') },
    ...(last ? [{ text: t('idea.losesTo', { name: last.name }) }] : []),
    { text: t('idea.biggest') },
    { text: t('idea.selfDrawn') },
  ]

  if (!open) {
    return (
      <button
        ref={openerRef}
        type="button"
        onClick={() => setOpen(true)}
        className="fixed z-30 right-4 md:right-6 bottom-[max(1rem,env(safe-area-inset-bottom))] inline-flex items-center gap-2 h-12 pl-4 pr-5 rounded-full bg-felt text-[#fff] text-sm font-medium shadow-[0_4px_16px_rgba(0,0,0,0.16)] hover:bg-felt-deep transition-colors"
      >
        <MessageCircle size={18} strokeWidth={1.5} aria-hidden="true" />{t('ask')}
      </button>
    )
  }

  return (
    <section
      role="dialog"
      aria-label={t('askLabel')}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); close() } }}
      style={keyboard ? { bottom: keyboard, maxHeight: `calc(100dvh - ${keyboard}px - 1rem)` } : undefined}
      className="fixed z-40 inset-x-0 bottom-0 h-[75dvh] rounded-t-2xl md:inset-x-auto md:right-6 md:bottom-4 md:w-[400px] md:h-[min(600px,calc(100dvh-2rem))] md:rounded-2xl flex flex-col bg-white border border-stone-900/10 shadow-[0_8px_32px_rgba(0,0,0,0.16)] overflow-hidden"
    >
      <header className="flex items-center gap-2 h-14 shrink-0 pl-5 pr-3 border-b border-stone-900/[0.08]">
        <h2 className="flex-1 text-base font-semibold">{t('askLabel')}</h2>
        {turns.length > 0 && !busy && (
          <button type="button" onClick={() => setTurns([])} className={btn.ghost}>{t('clear')}</button>
        )}
        <button type="button" onClick={close} aria-label={t('close')} className="w-10 h-10 inline-flex items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors">
          <X size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </header>

      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-5">
        {turns.length === 0 ? (
          <ul className="flex flex-col gap-2">
            {ideas.map((idea) => (
              <li key={idea.text}>
                <button
                  type="button"
                  onClick={() => ask(idea.text, idea.recap)}
                  className="w-full min-h-11 px-4 py-2 rounded-lg border border-stone-900/10 text-left text-sm text-stone-800 hover:bg-stone-50 transition-colors"
                >
                  {idea.text}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <ol className="space-y-5" aria-live="polite" aria-busy={busy}>
            {turns.map((turn, i) => (
              <li key={i} className="space-y-3 text-sm leading-relaxed">
                <p className="w-fit max-w-[85%] ml-auto px-3.5 py-2 rounded-2xl rounded-br-md bg-stone-100 text-stone-900">{turn.question}</p>
                {turn.answer && <p className="whitespace-pre-line text-stone-900">{turn.answer}</p>}
                {turn.state === 'writing' && !turn.answer && <p className="text-stone-500">{t('shuffling')}</p>}
                {turn.state === 'failed' && <p role="alert" className="text-danger">{turn.error}</p>}
              </li>
            ))}
          </ol>
        )}
      </div>

      {turns.length > 0 && (
        <div className="flex gap-2 shrink-0 px-5 pb-3 overflow-x-auto [scrollbar-width:none]">
          {ideas.map((idea) => (
            <button
              key={idea.text}
              type="button"
              disabled={busy}
              onClick={() => ask(idea.text, idea.recap)}
              className="shrink-0 h-9 px-3 rounded-full border border-stone-900/10 text-xs text-stone-600 hover:bg-stone-50 hover:text-stone-900 transition-colors disabled:opacity-40"
            >
              {idea.text}
            </button>
          ))}
        </div>
      )}
      <form
        onSubmit={(e) => { e.preventDefault(); ask(text.trim()) }}
        className="flex gap-2 shrink-0 px-5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-stone-900/[0.08]"
      >
        {/* 16px text, or iPhones zoom in when it gets focus. */}
        <input
          ref={inputRef}
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t('askPlaceholder')}
          aria-label={t('askPlaceholder')}
          maxLength={500}
          className={`${inputClass} !h-11 text-base`}
        />
        <button type="submit" disabled={!text.trim() || busy} aria-label={t('send')} className={`${btn.primary} !h-11 !w-11 !px-0 shrink-0`}>
          <ArrowUp size={18} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </form>
    </section>
  )
}
