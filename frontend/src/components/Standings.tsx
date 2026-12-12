import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi } from '../api/client'
import { formatSigned, scoreColor } from '../lib/format'
import { Avatar } from './Avatar'

/** Everyone from first to last, with how far they are behind the leader. */
export function Standings() {
  const { t } = useTranslation()
  const { data: standings } = useQuery({ queryKey: ['standings'], queryFn: gameApi.standings })
  if (!standings?.length) return null
  const [first, second] = standings

  return (
    <section className="shrink-0 bg-white rounded-xl border border-stone-900/[0.08] overflow-hidden">
      <h2 className="flex items-center h-11 px-4 border-b border-stone-900/[0.08] text-sm font-semibold text-stone-900">{t('standings')}</h2>
      <ol className="py-1">
        {standings.map((s) => {
          const behind = first.score - s.score
          const ahead = s === first && second ? s.score - second.score : 0
          // Same score, same place.
          const place = standings.findIndex((o) => o.score === s.score) + 1
          return (
            <li key={s.id} className={`flex items-center gap-3 min-h-11 px-4 ${s.removed ? 'text-stone-400' : ''}`}>
              <span className="w-4 text-sm text-stone-500 tabular-nums">{place}</span>
              <Avatar name={s.name} color={s.color} avatarPath={s.avatar_path} size="sm" muted={s.removed} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium leading-5">{s.name}</span>
                {(behind > 0 || ahead > 0) && (
                  <span className="block text-xs leading-4 text-stone-500 tabular-nums">
                    {behind > 0 ? t('behind', { count: behind }) : t('ahead', { count: ahead })}
                  </span>
                )}
              </span>
              <span className={`text-lg font-semibold tabular-nums ${scoreColor(s.score)}`}>{formatSigned(s.score)}</span>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
