import { useTranslation } from 'react-i18next'
import { formatSigned, scoreColor } from '../lib/format'
import type { headToHead } from '../lib/story'
import { Avatar } from './Avatar'
import { Card } from './Card'
import type { StatPerson } from './Statistics'

interface HeadToHeadProps {
  people: StatPerson[]
  versus: ReturnType<typeof headToHead>
  /** How many rounds were played, to say when some don't tell who paid. */
  rounds: number
}

/** Who has won points from whom. */
export function HeadToHead({ people, versus, rounds }: HeadToHeadProps) {
  const { t } = useTranslation()
  if (!versus.known || people.length < 2) return null
  const most = Math.max(...people.flatMap((a) => people.map((b) => Math.abs(versus.net(a.id, b.id) ?? 0))), 1)

  return (
    <Card title={t('whoPaysWhom')}>
      <p className="-mt-2 mb-3 text-xs text-stone-500">
        {t('whoPaysWhomHint')}
        {versus.known < rounds && <> {t('someRoundsUnknown', { known: versus.known, count: rounds })}</>}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0.5 text-sm tabular-nums">
          <thead>
            <tr>
              <td />
              {people.map((p) => (
                <th key={p.id} scope="col" className="pb-1 min-w-14 text-xs font-normal text-stone-500">
                  {t('fromPerson', { name: p.name })}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map((a) => (
              <tr key={a.id}>
                <th scope="row" className="pr-3 text-left font-medium">
                  <span className="flex items-center gap-2">
                    <Avatar name={a.name} color={a.color} avatarPath={a.avatar_path} size="xs" muted={a.removed} />{a.name}
                  </span>
                </th>
                {people.map((b) => {
                  const net = versus.net(a.id, b.id)
                  if (a.id === b.id) return <td key={b.id} aria-hidden="true" />
                  return (
                    <td
                      key={b.id}
                      className={`h-11 rounded text-center font-medium ${scoreColor(net ?? 0)}`}
                      style={{
                        // Stronger tint for bigger amounts; the number carries the meaning.
                        backgroundColor: net
                          ? `color-mix(in srgb, var(--color-${net > 0 ? 'up' : 'down'}) ${4 + Math.round((Math.abs(net) / most) * 14)}%, var(--color-white))`
                          : 'var(--color-stone-50)',
                      }}
                    >
                      {net === null ? '–' : formatSigned(net)}
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
