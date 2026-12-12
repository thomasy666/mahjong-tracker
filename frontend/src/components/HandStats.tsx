import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { playerColor } from '../lib/format'
import { handStats, type WonRound } from '../lib/handStats'
import { handName } from '../lib/rules'

interface HandStatsProps {
  rounds: WonRound[]
  /** Whoever the ids in the rounds refer to. */
  people: { id: number; name: string; color: string; removed: boolean }[]
}

/** How big everyone wins and with what. Only covers rounds entered as wins. */
export function HandStats({ rounds, people: everyone }: HandStatsProps) {
  const { t } = useTranslation()
  const { players, kinds, biggest } = useMemo(() => handStats(rounds), [rounds])

  if (!biggest) return <p className="text-sm text-stone-500">{t('noHandStats')}</p>

  const people = everyone
    .filter((p) => !p.removed || players.has(p.id))
    .map((p) => ({ ...p, stats: players.get(p.id) }))
    .sort((a, b) => (b.stats?.wins ?? 0) - (a.stats?.wins ?? 0))
  const tracked = rounds.filter((r) => r.events?.some((e) => e.kind === 'win')).length
  const { event } = biggest
  const biggestHands = event.hands.map((h) => handName(t, h) + (h.count > 1 ? ` ×${h.count}` : ''))

  const dot = (color: string) => (
    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: playerColor(color) }} aria-hidden="true" />
  )

  return (
    <div className="space-y-6">
      <section>
        <h3 className="text-sm font-semibold text-stone-900">{t('howYouWin')}</h3>
        <p className="mt-1 text-xs text-stone-500">{t('fromRounds', { count: tracked })}</p>
        <div className="mt-3 rounded-lg border border-stone-900/[0.08] px-4 py-3">
          <p className="text-xs text-stone-500">{t('biggestHand')}</p>
          <p className="mt-1 text-sm text-stone-900">
            <span className="font-medium">{people.find((p) => p.id === event.player)?.name}</span>{' '}
            <span className="font-medium tabular-nums">{t('pointCount', { count: event.points })}</span>
            <span className="text-stone-500"> · {biggest.round.session_name && `${biggest.round.session_name}, `}{t('roundN', { number: biggest.round.number })}</span>
          </p>
          {biggestHands.length > 0 && <p className="mt-1 text-sm text-stone-500">{biggestHands.join(t('listSeparator'))}</p>}
        </div>
        <div className="mt-3 overflow-x-auto">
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
              {people.map(({ id, name, color, stats }) => (
                <tr key={id} className="border-b border-stone-900/[0.05] text-stone-700">
                  <th scope="row" className="py-2 pr-2 text-left font-medium text-stone-800">
                    <span className="inline-flex items-center gap-2">{dot(color)}{name}</span>
                  </th>
                  <td className="pl-2 text-right font-medium text-stone-900">{stats?.wins ?? 0}</td>
                  <td className="pl-2 text-right">{stats?.wins ? `${Math.round((stats.selfDrawn / stats.wins) * 100)}%` : '–'}</td>
                  <td className="pl-2 text-right">{stats?.wins ? stats.average.toFixed(1) : '–'}</td>
                  <td className="pl-2 text-right">{stats?.biggest || '–'}</td>
                  <td className="pl-2 text-right">{stats?.dealtIn ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-stone-900">{t('whatYouWinWith')}</h3>
        <p className="mt-1 text-xs text-stone-500">{t('whatYouWinWithHint')}</p>
        <div className="mt-2 overflow-x-auto">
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
              {kinds.map((kind) => (
                <tr key={kind.id} className="border-t border-stone-900/[0.05]">
                  <th scope="row" className="py-2 text-left font-normal text-stone-700">{handName(t, kind)}</th>
                  {people.map(({ id, stats }) => {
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
      </section>
    </div>
  )
}
