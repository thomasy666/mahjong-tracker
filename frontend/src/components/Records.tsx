import { useMemo, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { formatSigned } from '../lib/format'
import { useHandName } from '../lib/rules'
import { records, type StoryRound } from '../lib/story'
import { Avatar } from './Avatar'
import { Card } from './Card'
import type { StatPerson } from './Statistics'

/** The biggest hand, the longest streak and the best comeback. */
export function Records({ people, rounds }: { people: StatPerson[]; rounds: StoryRound[] }) {
  const { t } = useTranslation()
  const handName = useHandName()
  const { hand, win, streak, comeback } = useMemo(() => records(rounds), [rounds])

  const at = (round: StoryRound) =>
    [round.session_name, t('roundN', { number: round.number })].filter(Boolean).join(' · ')
  const span = (from: StoryRound, to: StoryRound) =>
    [to.session_name, t('roundsFromTo', { from: from.number, to: to.number })].filter(Boolean).join(' · ')

  const items: { label: string; player?: number; value: string; detail: ReactNode }[] = [
    hand
      ? {
          label: t('biggestHand'), player: hand.event.player, value: t('pointCount', { count: hand.event.points }),
          detail: [
            hand.event.hands.map((h) => handName(h) + (h.count > 1 ? ` ×${h.count}` : '')).join(t('listSeparator')),
            at(hand.round),
          ].filter(Boolean).join(' · '),
        }
      : { label: t('biggestHand'), value: '–', detail: t('needsWins') },
    win
      ? { label: t('biggestRound'), player: win.player, value: formatSigned(win.points), detail: at(win.round) }
      : { label: t('biggestRound'), value: '–', detail: '' },
    streak
      ? { label: t('longestStreak'), player: streak.player, value: t('inARow', { count: streak.length }), detail: span(streak.from, streak.to) }
      : { label: t('longestStreak'), value: '–', detail: t('needsStreak') },
    comeback
      ? {
          label: t('bestComeback'), player: comeback.player,
          value: t('fromTo', { from: formatSigned(comeback.low), to: formatSigned(comeback.high) }),
          detail: span(comeback.from, comeback.to),
        }
      : { label: t('bestComeback'), value: '–', detail: t('needsComeback') },
  ]

  return (
    <Card title={t('records')}>
      <ul className="-my-1">
        {items.map(({ label, player, value, detail }) => {
          const who = people.find((p) => p.id === player)
          return (
            <li key={label} className="flex items-center gap-3 py-2.5 border-t border-stone-900/[0.05] first:border-0">
              {who
                ? <Avatar name={who.name} color={who.color} avatarPath={who.avatar_path} size="sm" muted={who.removed} />
                : <span className="w-8 h-8 shrink-0 rounded-full border border-dashed border-stone-900/20" aria-hidden="true" />}
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-stone-900">
                  <span className="text-stone-500">{label}</span>{who && <> · <span className="font-medium">{who.name}</span></>}
                </span>
                <span className="block text-xs leading-5 text-stone-500">{detail}</span>
              </span>
              <span className="shrink-0 text-base font-semibold tabular-nums">{value}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
