import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi } from '../api/client'
import { formatSigned, playerColor, scoreColor } from '../lib/format'

/** Per-player win rate, best and worst hand for this session, for the sidebar. */
export function SessionStats({ onShowAll }: { onShowAll: () => void }) {
  const { t } = useTranslation()
  const { data: stats } = useQuery({ queryKey: ['statistics'], queryFn: gameApi.statistics })
  const rows = stats?.filter((s) => s.rounds > 0) ?? []
  if (!rows.length) return null

  return (
    <section className="bg-white rounded-xl border border-stone-900/[0.08] overflow-hidden">
      <div className="flex items-center justify-between h-11 px-4 border-b border-stone-900/[0.08]">
        <h2 className="text-sm font-semibold text-stone-900">{t('statistics')}</h2>
        <button type="button" onClick={onShowAll} className="text-sm text-stone-500 hover:text-stone-900 transition-colors">
          {t('more')}
        </button>
      </div>
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr className="text-xs text-stone-500">
            <th scope="col" className="h-8 pl-4 text-left font-normal">{t('players')}</th>
            <th scope="col" className="text-right font-normal">{t('winRate')}</th>
            <th scope="col" className="text-right font-normal">{t('best')}</th>
            <th scope="col" className="pr-4 text-right font-normal">{t('worst')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} className={`border-t border-stone-900/[0.05] ${s.removed ? 'text-stone-400' : ''}`}>
              <th scope="row" className="h-9 pl-4 text-left font-medium text-stone-800">
                <span className="inline-flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: playerColor(s.color) }} aria-hidden="true" />
                  {s.name}
                </span>
              </th>
              <td className="text-right text-stone-700">{s.win_rate}%</td>
              <td className={`text-right ${scoreColor(s.best)}`}>{formatSigned(s.best)}</td>
              <td className={`pr-4 text-right ${scoreColor(s.worst)}`}>{formatSigned(s.worst)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
