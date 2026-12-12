import { useTranslation } from 'react-i18next'
import { formatSigned, scoreColor } from '../lib/format'
import { PLAIN, type HandStatistics } from '../lib/handStats'
import { useHandName } from '../lib/rules'
import type { headToHead } from '../lib/story'
import { Avatar } from './Avatar'
import type { StatPerson } from './Statistics'

interface PersonCardProps {
  person: StatPerson
  people: StatPerson[]
  hands: HandStatistics
  versus: ReturnType<typeof headToHead>
  /** Hands that come with luck rather than choice, like flowers. */
  extras: Set<string>
  /** Whether any round recorded its winning hands. */
  tracked: boolean
}

/** How one person plays, in a few lines. */
export function PersonCard({ person, people, hands, versus, extras, tracked }: PersonCardProps) {
  const { t } = useTranslation()
  const handName = useHandName()
  const own = hands.players.get(person.id)
  const favorite = hands.kinds
    .filter((k) => own?.kinds[k.id] && k.id !== PLAIN && !extras.has(k.id))
    .sort((a, b) => own!.kinds[b.id] - own!.kinds[a.id])[0]
  const rivals = people
    .map((p) => ({ name: p.name, net: versus.net(person.id, p.id) ?? 0 }))
    .sort((a, b) => a.net - b.net)
  const worst = rivals[0]?.net < 0 ? rivals[0] : null
  const best = rivals.at(-1)!.net > 0 ? rivals.at(-1)! : null

  const facts: [string, string][] = [
    ...(tracked
      ? [
          [t('handsWon'), `${own?.wins ?? 0}`],
          [t('favoriteHand'), favorite ? handName(favorite) : '–'],
          [t('averageWin'), own?.wins ? t('pointCount', { count: Math.round(own.average * 10) / 10 }) : '–'],
          [t('drawsOwn'), own?.wins ? `${Math.round((own.selfDrawn / own.wins) * 100)}%` : '–'],
        ] as [string, string][]
      : []),
    [t('winsFrom'), best ? `${best.name} ${formatSigned(best.net)}` : '–'],
    [t('losesTo'), worst ? `${worst.name} ${formatSigned(worst.net)}` : '–'],
  ]

  return (
    <li className="bg-white rounded-xl border border-stone-900/[0.08] p-4">
      <div className="flex items-center gap-3 mb-3">
        <Avatar name={person.name} color={person.color} avatarPath={person.avatar_path} muted={person.removed} />
        <h3 className="min-w-0 flex-1 truncate text-base font-semibold">{person.name}</h3>
        <span className={`text-2xl font-semibold tabular-nums ${scoreColor(person.score)}`}>{formatSigned(person.score)}</span>
      </div>
      <dl className="text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-1">
            <dt className="shrink-0 text-stone-500">{label}</dt>
            <dd className="text-right text-stone-900 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </li>
  )
}
