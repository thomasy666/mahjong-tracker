import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { RoundEvent } from '../lib/round'
import { useHandName } from '../lib/rules'

interface RoundEventsProps {
  events: RoundEvent[]
  nameOf: (id: number) => string
  /** Leave out to only show them. */
  onRemove?: (index: number) => void
}

/** The wins and payments of a round, in order. */
export function RoundEvents({ events, nameOf, onRemove }: RoundEventsProps) {
  const { t } = useTranslation()
  const handName = useHandName()
  return (
    <ol aria-label={t('thisRound')} className="border-t border-stone-900/[0.08] divide-y divide-stone-900/[0.06]">
      {events.map((e, i) => {
        const details = [
          e.source === 'all'
            ? t(e.kind === 'win' ? 'selfDrawn' : 'everyonePays')
            : t(e.kind === 'win' ? 'offDiscard' : 'paidBy', { name: nameOf(e.source) }),
          ...e.hands.map((h) => handName(h) + (h.count > 1 ? ` ×${h.count}` : '')),
        ]
        return (
          <li key={i} className="flex items-center gap-3 min-h-10 px-4 text-sm">
            <span className="shrink-0 font-medium text-stone-900">
              {t(e.kind === 'win' ? 'playerWon' : 'playerPaid', { name: nameOf(e.player) })}
            </span>
            <span className="min-w-0 flex-1 py-2 text-stone-500">{details.join(t('listSeparator'))}</span>
            <span className="shrink-0 tabular-nums text-stone-700">{t('pointCount', { count: e.points })}</span>
            {onRemove && <button
              type="button"
              onClick={() => onRemove(i)}
              aria-label={t('removeEvent', { name: nameOf(e.player) })}
              className="shrink-0 w-9 h-9 -mr-2 flex items-center justify-center rounded-md text-stone-400 hover:bg-stone-100 hover:text-stone-900 transition-colors"
            >
              <X size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>}
          </li>
        )
      })}
    </ol>
  )
}
