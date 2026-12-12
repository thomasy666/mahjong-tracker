import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi, type Round } from '../api/client'
import { adminErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { formatSigned, scoreColor } from '../lib/format'
import { Modal } from './Modal'
import { RoundEvents } from './RoundEvents'

/** Correct or delete one past round. The admin code is part of the same form. */
export function RoundEditor({ round, onClose }: { round: Round; onClose: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const [code, setCode] = useState('')
  const [scores, setScores] = useState<Record<number, string>>(
    () => Object.fromEntries(round.scores.map((s) => [s.player_id, String(s.delta)])),
  )

  // Current players, plus anyone since removed who played this round.
  const people = (players ?? []).map((p) => ({ id: p.id, name: p.name }))
  for (const s of round.scores) {
    if (!people.some((p) => p.id === s.player_id)) people.push({ id: s.player_id, name: s.player_name })
  }

  const deltaOf = (id: number) => Number.parseInt(scores[id] ?? '', 10) || 0
  const deltas = people.map((p) => ({ player_id: p.id, delta: deltaOf(p.id) }))
    .filter((s) => s.delta !== 0 || round.scores.some((old) => old.player_id === s.player_id))
  const total = deltas.reduce((sum, s) => sum + s.delta, 0)

  const done = () => {
    invalidateGameData(queryClient)
    onClose()
  }
  const save = useMutation({ mutationFn: () => roundsApi.update(round.id, deltas, code), onSuccess: done })
  const remove = useMutation({ mutationFn: () => roundsApi.delete(round.id, code), onSuccess: done })
  const pending = save.isPending || remove.isPending
  const error = save.error ?? remove.error
  const canSave = total === 0 && deltas.some((s) => s.delta !== 0) && !!code && !pending

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canSave) return
    remove.reset()
    save.mutate()
  }

  return (
    <Modal title={t('editRound', { number: round.number })} onClose={onClose} locked={pending}>
      <form onSubmit={submit}>
        {round.events && (
          <div className="mb-4 -mx-4">
            <RoundEvents events={round.events} nameOf={(id) => people.find((p) => p.id === id)?.name ?? ''} />
            <p className="px-4 pt-3 border-t border-stone-900/[0.08] text-xs text-stone-500">{t('editDropsWins')}</p>
          </div>
        )}
        <div className="space-y-2">
          {people.map((p) => (
            <div key={p.id} className="flex items-center gap-3">
              <label htmlFor={`edit-${p.id}`} className="flex-1 truncate text-sm text-stone-800">{p.name}</label>
              <input
                id={`edit-${p.id}`}
                type="number"
                step="1"
                value={scores[p.id] ?? ''}
                placeholder="0"
                onChange={(e) => setScores((prev) => ({ ...prev, [p.id]: e.target.value }))}
                className={`${inputClass} !w-32 text-right tabular-nums font-medium ${scoreColor(deltaOf(p.id))}`}
              />
            </div>
          ))}
        </div>
        <p className="flex justify-between mt-3 text-sm text-stone-500 tabular-nums">
          {total === 0 ? t('sum') : t('sumMustBeZero')}
          <span className={`font-medium ${total === 0 ? 'text-stone-500' : 'text-down'}`}>{formatSigned(total)}</span>
        </p>
        <input
          type="password"
          value={code}
          onChange={(e) => { setCode(e.target.value); save.reset(); remove.reset() }}
          placeholder={t('enterAdminCode')}
          aria-label={t('enterAdminCode')}
          autoComplete="off"
          className={`${inputClass} mt-4`}
        />
        {error && <p role="alert" className="mt-2 text-sm text-danger">{adminErrorMessage(error, t)}</p>}
        <div className="flex items-center gap-2 mt-4">
          <button
            type="button"
            onClick={() => { save.reset(); remove.mutate() }}
            disabled={!code || pending}
            className={`${btn.ghost} -ml-2 mr-auto hover:text-danger`}
          >
            {t('deleteRound')}
          </button>
          <button type="button" onClick={onClose} disabled={pending} className={btn.secondary}>{t('cancel')}</button>
          <button type="submit" disabled={!canSave} className={btn.primary}>{t('save')}</button>
        </div>
      </form>
    </Modal>
  )
}
