import { useEffect } from 'react'
import { Undo2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const VISIBLE_MS = 10_000

interface UndoToastProps {
  message: string
  pending: boolean
  onUndo: () => void
  onExpire: () => void
}

/** Shown right after recording a round; undoing here needs no admin code. Key it by round. */
export function UndoToast({ message, pending, onUndo, onExpire }: UndoToastProps) {
  const { t } = useTranslation()
  useEffect(() => {
    if (pending) return
    const timer = setTimeout(onExpire, VISIBLE_MS)
    return () => clearTimeout(timer)
  }, [pending, onExpire])

  return (
    <div
      role="status"
      className="fixed z-40 left-1/2 -translate-x-1/2 bottom-[max(1rem,env(safe-area-inset-bottom))] flex items-center gap-4 h-12 pl-4 pr-2 rounded-xl bg-stone-900 text-white text-sm whitespace-nowrap shadow-[0_8px_24px_rgba(0,0,0,0.18)]"
    >
      {message}
      <button
        type="button"
        onClick={onUndo}
        disabled={pending}
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg font-medium bg-white/10 hover:bg-white/20 transition-colors disabled:opacity-50"
      >
        <Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />
        {t('undo')}
      </button>
    </div>
  )
}
