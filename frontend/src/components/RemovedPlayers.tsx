import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { gameApi } from '../api/client'
import { formatSigned } from '../lib/format'

/** Players who left but still have rounds in this session, as one quiet line. */
export function RemovedPlayers() {
  const { t } = useTranslation()
  const { data: standings } = useQuery({ queryKey: ['standings'], queryFn: gameApi.standings })
  const removed = standings?.filter((p) => p.removed) ?? []
  if (!removed.length) return null
  return (
    <p className="px-1 text-sm text-stone-500">
      {t('removedPlayer')}
      {removed.map((p) => (
        <span key={p.id} className="ml-3">
          {p.name} <span className="tabular-nums">{formatSigned(p.score)}</span>
        </span>
      ))}
    </p>
  )
}
