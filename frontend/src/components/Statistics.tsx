import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi } from '../api/client'
import { formatSigned, playerColor, scoreColor } from '../lib/format'
import { HandStats } from './HandStats'
import { ScoreChart } from './ScoreChart'

export function Statistics() {
  const { t } = useTranslation()
  const { data: stats, isPending, isError } = useQuery({
    queryKey: ['statistics'],
    queryFn: gameApi.statistics,
  })

  if (isPending) return <div className="p-4 text-stone-400">{t('loading')}</div>
  if (isError) return <div className="p-4 text-danger">{t('loadError')}</div>
  if (!stats.length) return <p className="p-4 text-stone-400">{t('noStatistics')}</p>

  return (
    <div className="space-y-6">
      <ScoreChart className="h-64" />
      <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="border-b border-stone-900/10 text-left text-stone-500">
            <th className="p-2 font-medium">{t('players')}</th>
            <th className="p-2 font-medium text-right">{t('rounds')}</th>
            <th className="p-2 font-medium text-right">{t('winRate')}</th>
            <th className="p-2 font-medium text-right">{t('avg')}</th>
            <th className="p-2 font-medium text-right">{t('best')}</th>
            <th className="p-2 font-medium text-right">{t('worst')}</th>
          </tr>
        </thead>
        <tbody>
          {stats.map((s) => (
            <tr key={s.id} className={`border-b border-stone-100 ${s.removed ? 'text-stone-400' : ''}`}>
              <td className="p-2 font-medium">
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: playerColor(s.color) }} aria-hidden="true" />
                  {s.name}
                </span>
              </td>
              <td className="p-2 text-right">{s.rounds}</td>
              <td className="p-2 text-right">{s.win_rate}%</td>
              <td className={`p-2 text-right ${scoreColor(s.avg)}`}>{formatSigned(s.avg)}</td>
              <td className={`p-2 text-right ${scoreColor(s.best)}`}>{formatSigned(s.best)}</td>
              <td className={`p-2 text-right ${scoreColor(s.worst)}`}>{formatSigned(s.worst)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <HandStats />
    </div>
  )
}
