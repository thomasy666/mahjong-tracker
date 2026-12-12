import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi } from '../api/client'
import { btn } from '../lib/buttons'
import { highlights } from '../lib/story'
import { Avatar } from './Avatar'

/** A few things worth mentioning about the night; they change as rounds are recorded. */
export function Tonight({ onShowAll }: { onShowAll: () => void }) {
  const { t } = useTranslation()
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const { data: rounds } = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const items = useMemo(
    () => (players && rounds?.length ? highlights([...rounds].reverse(), players.map((p) => p.id)) : []),
    [players, rounds],
  )
  if (!items.length) return null

  return (
    <section className="shrink-0 md:col-span-2 bg-white rounded-xl border border-stone-900/[0.08] overflow-hidden">
      <div className="flex items-center justify-between h-11 px-4 border-b border-stone-900/[0.08]">
        <h2 className="text-sm font-semibold text-stone-900">{t('tonight')}</h2>
        <button type="button" onClick={onShowAll} className={`${btn.ghost} -mr-2`}>{t('allStatistics')}</button>
      </div>
      <ul className="py-1">
        {items.map(({ key, player, count, round }) => {
          const who = players!.find((p) => p.id === player)
          if (!who) return null
          return (
            <li key={key} className="flex items-center gap-3 min-h-11 px-4 py-1 text-sm leading-5 text-stone-700">
              <Avatar name={who.name} color={who.color} avatarPath={who.avatar_path} size="xs" />
              {t(`highlight.${key}`, { name: who.name, count, round })}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
