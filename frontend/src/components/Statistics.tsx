import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi, type Statistic } from '../api/client'
import { formatSigned } from '../lib/format'

export function Statistics() {
  const { t } = useTranslation()
  const { data: stats, isLoading, isError } = useQuery({
    queryKey: ['statistics'],
    queryFn: gameApi.statistics,
  })

  if (isLoading) return <div className="p-4 text-gray-400">{t('loading')}</div>
  if (isError) return <div className="p-4 text-red-600">{t('loadError')}</div>
  if (!stats?.length) return <p className="p-4 text-gray-400">{t('noStatistics')}</p>

  return (
    <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-2">{t('players')}</th>
              <th className="p-2">{t('rounds')}</th>
              <th className="p-2">{t('winRate')}</th>
              <th className="p-2">{t('avg')}</th>
              <th className="p-2">{t('best')}</th>
              <th className="p-2">{t('worst')}</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((s: Statistic) => (
              <tr key={s.name} className="border-b hover:bg-gray-50">
                <td className="p-2 font-medium">{s.name}</td>
                <td className="p-2">{s.rounds}</td>
                <td className="p-2">{s.win_rate}%</td>
                <td className="p-2" style={{ color: s.avg >= 0 ? '#22c55e' : '#ef4444' }}>
                  {formatSigned(s.avg)}
                </td>
                <td className="p-2 text-green-600">{formatSigned(s.best)}</td>
                <td className="p-2 text-red-600">{formatSigned(s.worst)}</td>
              </tr>
            ))}
          </tbody>
        </table>
    </div>
  )
}
