import { useMemo, useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { roundsApi, playersApi, type Round } from '../api/client'
import { AdminModal } from './AdminModal'
import { RoundEditor } from './RoundEditor'
import { InlineFeedback } from './InlineFeedback'
import { getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { formatSigned, scoreColor } from '../lib/format'
import { btn } from '../lib/buttons'
import { Pencil, Undo2 } from 'lucide-react'

interface Column {
  id: number
  name: string
  removed: boolean
}

export function RoundHistory() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: rounds, isPending } = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const [showAdminModal, setShowAdminModal] = useState(false)
  const [editing, setEditing] = useState<Round | null>(null)
  const [error, setError] = useState<string | null>(null)

  const deleteMutation = useMutation({
    mutationFn: ({ id, code }: { id: number; code: string }) => roundsApi.delete(id, code),
    onSuccess: () => { invalidateGameData(queryClient); setError(null) },
    onError: (err) => setError(getErrorMessage(err, t('deleteError'))),
  })

  // Current players first, then anyone who only appears in past rounds (removed).
  const { columns, totals } = useMemo(() => {
    const cols: Column[] = (players ?? []).map((p) => ({ id: p.id, name: p.name, removed: false }))
    const known = new Set(cols.map((c) => c.id))
    const sums: Record<number, number> = {}
    for (const round of [...(rounds ?? [])].reverse()) {
      for (const s of round.scores) {
        sums[s.player_id] = (sums[s.player_id] ?? 0) + s.delta
        if (!known.has(s.player_id)) {
          known.add(s.player_id)
          cols.push({ id: s.player_id, name: s.player_name, removed: true })
        }
      }
    }
    return { columns: cols, totals: sums }
  }, [players, rounds])

  const latest = rounds?.[0]
  const handleUndo = (code: string) => {
    setShowAdminModal(false)
    if (latest) deleteMutation.mutate({ id: latest.id, code })
  }

  if (isPending) return <div className="p-4 text-stone-400">{t('loading')}</div>

  return (
    <div>
      {latest && (
        <div className="flex justify-between items-center gap-3 mb-3">
          <span className="text-sm text-stone-500">{t('roundCount', { count: rounds.length })}</span>
          <button
            onClick={() => setShowAdminModal(true)}
            disabled={deleteMutation.isPending}
            className={`${btn.secondary} !h-8 !px-3`}
          >
            <Undo2 size={16} strokeWidth={1.5} aria-hidden="true" />{t('undoLast')}
          </button>
        </div>
      )}

      {error && <InlineFeedback message={error} tone="error" />}

      {!rounds?.length ? (
        <div className="text-center text-stone-500 py-8">{t('noRounds')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead className="sticky top-0 bg-white">
              <tr className="border-b border-stone-900/10">
                <th scope="col" className="text-left py-2 px-1 text-stone-400 font-normal">#</th>
                {columns.map((c) => (
                  <th
                    key={c.id}
                    scope="col"
                    title={c.name}
                    className={`text-right py-2 px-2 font-medium max-w-[72px] truncate ${c.removed ? 'text-stone-400 line-through' : 'text-stone-600'}`}
                  >
                    {c.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rounds.map((round) => {
                const scoreMap = new Map(round.scores.map((s) => [s.player_id, s.delta]))
                return (
                  <tr key={round.id} className="border-b border-stone-100">
                    <th scope="row" className="py-1.5 px-1 text-left font-normal">
                      <button
                        type="button"
                        onClick={() => setEditing(round)}
                        aria-label={t('editRound', { number: round.number })}
                        className="inline-flex items-center gap-1.5 h-8 px-1 -mx-1 rounded text-stone-500 hover:text-stone-900 transition-colors"
                      >
                        {round.number}
                        <Pencil size={12} strokeWidth={1.5} aria-hidden="true" className="text-stone-400" />
                      </button>
                    </th>
                    {columns.map((c) => {
                      const delta = scoreMap.get(c.id)
                      return (
                        <td key={c.id} className={`py-1.5 px-2 text-right font-mono ${delta === undefined ? 'text-stone-300' : scoreColor(delta)}`}>
                          {delta === undefined ? '–' : formatSigned(delta)}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
            <tfoot className="sticky bottom-0 bg-white">
              <tr className="border-t border-stone-900/20">
                <th scope="row" className="py-2 px-1 text-left font-semibold text-stone-600">{t('total')}</th>
                {columns.map((c) => {
                  const sum = totals[c.id] ?? 0
                  return (
                    <td key={c.id} className={`py-2 px-2 text-right font-mono font-semibold ${scoreColor(sum)}`}>
                      {formatSigned(sum)}
                    </td>
                  )
                })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {editing && <RoundEditor round={editing} onClose={() => setEditing(null)} />}
      {showAdminModal && latest && (
        <AdminModal
          onVerified={handleUndo}
          onClose={() => setShowAdminModal(false)}
          description={t('confirmUndo', { number: latest.number })}
          confirmLabel={t('undoLast')}
          danger
        />
      )}
    </div>
  )
}
