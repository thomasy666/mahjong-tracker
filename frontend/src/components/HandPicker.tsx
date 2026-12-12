import { Minus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { HandRule } from '../api/client'
import { multiplier, type HandCounts } from '../lib/round'
import { useHandName } from '../lib/rules'

interface HandPickerProps {
  hands: HandRule[]
  counts: HandCounts
  onChange: (counts: HandCounts) => void
}

/** Tap what was in the winning hand. Things that can repeat count up with each tap. */
export function HandPicker({ hands, counts, onChange }: HandPickerProps) {
  const { t } = useTranslation()
  const handName = useHandName()
  return (
    <div role="group" aria-label={t('handGroup')} className="flex flex-wrap gap-2">
      {hands.map((hand) => {
        const count = counts[hand.id] ?? 0
        const name = handName(hand)
        const set = (n: number) => onChange({ ...counts, [hand.id]: n })
        return (
          <div
            key={hand.id}
            className={`flex h-11 rounded-lg border text-sm transition-colors ${
              count > 0 ? 'bg-felt border-felt text-[#fff]' : 'bg-white border-stone-900/10 text-stone-800'
            }`}
          >
            {hand.repeats && count > 0 && (
              <button
                type="button"
                onClick={() => set(count - 1)}
                aria-label={t('oneLess', { name })}
                className="w-10 flex items-center justify-center rounded-l-lg border-r border-[#fff]/25 hover:bg-[#fff]/10 transition-colors"
              >
                <Minus size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              aria-pressed={count > 0}
              onClick={() => set(hand.repeats ? count + 1 : count > 0 ? 0 : 1)}
              className={`flex items-center gap-2 px-3 rounded-lg font-medium transition-colors ${count > 0 ? 'hover:bg-[#fff]/10' : 'hover:bg-stone-100'}`}
            >
              {name}
              {hand.repeats && count > 0 && <span className="tabular-nums">{hand.doubles ? `(${count})` : `×${count}`}</span>}
              <span className={`tabular-nums font-normal ${count > 0 ? 'text-[#fff]/80' : 'text-stone-500'}`}>
                {hand.doubles ? `×${multiplier(hand, Math.max(count, 1))}` : `+${hand.points * Math.max(count, 1)}`}
              </span>
            </button>
          </div>
        )
      })}
    </div>
  )
}
