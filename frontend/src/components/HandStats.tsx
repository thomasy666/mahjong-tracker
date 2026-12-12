import { useTranslation } from 'react-i18next'
import { playerColor } from '../lib/format'
import type { HandStatistics } from '../lib/handStats'
import { useHandName } from '../lib/rules'
import { Card } from './Card'

interface HandStatsProps {
  /** Whoever the ids in the statistics refer to. */
  people: { id: number; name: string; color: string }[]
  hands: HandStatistics
}

const dot = (color: string) => (
  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: playerColor(color) }} aria-hidden="true" />
)

/** How often and how big everyone wins. Only covers rounds entered as wins. */
export function HandTable({ people, hands, tracked }: HandStatsProps & { tracked: number }) {
  const { t } = useTranslation()
  return (
    <Card title={t('howYouWin')}>
      <p className="-mt-2 mb-2 text-xs text-stone-500">{t('fromRounds', { count: tracked })}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b border-stone-900/10 text-xs text-stone-500">
              <th scope="col" className="py-2 pr-2 text-left font-normal">{t('players')}</th>
              {['wins', 'selfDrawn', 'avgHand', 'bestHand', 'dealtIn'].map((key) => (
                <th key={key} scope="col" className="py-2 pl-2 text-right align-bottom font-normal">{t(key)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {people.map(({ id, name, color }) => {
              const stats = hands.players.get(id)
              return (
                <tr key={id} className="border-b border-stone-900/[0.05] last:border-0 text-stone-700">
                  <th scope="row" className="h-11 pr-2 text-left font-medium text-stone-800">
                    <span className="inline-flex items-center gap-2">{dot(color)}{name}</span>
                  </th>
                  <td className="pl-2 text-right font-medium text-stone-900">{stats?.wins ?? 0}</td>
                  <td className="pl-2 text-right">{stats?.wins ? `${Math.round((stats.selfDrawn / stats.wins) * 100)}%` : '–'}</td>
                  <td className="pl-2 text-right">{stats?.wins ? stats.average.toFixed(1) : '–'}</td>
                  <td className="pl-2 text-right">{stats?.biggest || '–'}</td>
                  <td className="pl-2 text-right">{stats?.dealtIn ?? 0}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

/** Which hands everyone wins with. */
export function HandKinds({ people, hands }: HandStatsProps) {
  const { t } = useTranslation()
  const handName = useHandName()
  return (
    <Card title={t('whatYouWinWith')}>
      <p className="-mt-2 mb-2 text-xs text-stone-500">{t('whatYouWinWithHint')}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs text-stone-500">
              <td />
              {people.map((p) => (
                <th key={p.id} scope="col" className="py-2 pl-3 text-left font-normal">
                  <span className="inline-flex items-center gap-1.5">{dot(p.color)}{p.name}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {hands.kinds.map((kind) => (
              <tr key={kind.id} className="border-t border-stone-900/[0.05]">
                <th scope="row" className="py-2 text-left font-normal text-stone-700">{handName(kind)}</th>
                {people.map(({ id }) => {
                  const stats = hands.players.get(id)
                  const count = stats?.kinds[kind.id] ?? 0
                  const share = stats?.wins ? Math.round((count / stats.wins) * 100) : 0
                  return (
                    <td key={id} title={`${share}%`} className="py-2 pl-3 w-[17%] align-bottom">
                      <span className={count ? 'text-stone-900' : 'text-stone-400'}>{count || '–'}</span>
                      <span className="block mt-1 h-1 rounded-full bg-stone-900/[0.06]" aria-hidden="true">
                        <span className="block h-full rounded-full bg-felt" style={{ width: `${share}%` }} />
                      </span>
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
