import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { peopleApi, playersApi, type Person, type Player } from '../api/client'
import { AdminModal } from './AdminModal'
import { ConfirmModal } from './ConfirmModal'
import { InlineFeedback } from './InlineFeedback'
import { Avatar } from './Avatar'
import { PersonEditor } from './PersonEditor'
import { getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { PALETTE } from '../lib/palette'

/** Leaving the session: plain confirm when they have no rounds in it, admin code when they do. */
type PendingLeave = { player: Player; locked: boolean } | null

const heading = 'mb-2 text-sm font-medium text-stone-500'

export function PlayerManager() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const { data: people = [] } = useQuery({ queryKey: ['people'], queryFn: peopleApi.list })
  const [newName, setNewName] = useState('')
  const [pickedColor, setPickedColor] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [pendingLeave, setPendingLeave] = useState<PendingLeave>(null)
  const [error, setError] = useState<string | null>(null)

  const others = people.filter((p) => !p.playing && !p.deleted)
  const deleted = people.filter((p) => p.deleted)
  const editing = people.find((p) => p.id === editingId && !p.deleted)
  // Suggest a color nobody has yet, so lines on the chart stay apart.
  const newColor = pickedColor ?? PALETTE.find((c) => !people.some((p) => p.color === c)) ?? PALETTE[0]

  const onSuccess = () => { invalidateGameData(queryClient); setError(null) }
  const onError = (err: unknown) => setError(getErrorMessage(err, t('saveError')))

  const addMutation = useMutation({
    mutationFn: () => playersApi.create(newName.trim(), newColor),
    onSuccess: () => { onSuccess(); setNewName(''); setPickedColor(null) },
    onError,
  })
  const joinMutation = useMutation({ mutationFn: playersApi.join, onSuccess, onError })
  const restoreMutation = useMutation({ mutationFn: peopleApi.restore, onSuccess, onError })
  const leaveMutation = useMutation({
    mutationFn: ({ id, code }: { id: number; code?: string }) => playersApi.delete(id, code),
    onSuccess,
    onError,
  })

  const requestLeave = async (player: Player) => {
    try {
      setPendingLeave({ player, locked: await playersApi.isLocked(player.id) })
    } catch (err) {
      onError(err)
    }
  }

  const confirmLeave = (code?: string) => {
    if (!pendingLeave) return
    leaveMutation.mutate({ id: pendingLeave.player.id, code })
    setPendingLeave(null)
  }

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (newName.trim() && !addMutation.isPending) addMutation.mutate()
  }

  const editButton = (id: number, person: Pick<Person, 'name' | 'color' | 'avatar_path'>, rounds?: number) => (
    <button
      type="button"
      onClick={() => setEditingId(id)}
      aria-label={`${t('editPerson')}: ${person.name}`}
      className="flex flex-1 min-w-0 items-center gap-3 h-12 px-2 -ml-2 rounded-lg text-left hover:bg-stone-100 transition-colors"
    >
      <Avatar name={person.name} color={person.color} avatarPath={person.avatar_path} size="sm" />
      <span className="truncate">{person.name}</span>
      {rounds !== undefined && <span className="shrink-0 text-xs text-stone-500">{t('roundCount', { count: rounds })}</span>}
    </button>
  )

  return (
    <div>
      <h3 className={heading}>{t('playingNow')}</h3>
      {players?.length === 0 && <p className="mb-6 text-sm text-stone-500">{t('nobodyPlaying')}</p>}
      <ul className="mb-6">
        {players?.map((p) => (
          <li key={p.id} className="flex items-center gap-2">
            {editButton(p.person_id, p)}
            <button type="button" onClick={() => requestLeave(p)} aria-label={`${t('leave')}: ${p.name}`} className={btn.ghost}>
              {t('leave')}
            </button>
          </li>
        ))}
      </ul>

      {others.length > 0 && (
        <>
          <h3 className={heading}>{t('playedBefore')}</h3>
          <ul className="mb-6">
            {others.map((p) => (
              <li key={p.id} className="flex items-center gap-2">
                {editButton(p.id, p, p.rounds)}
                <button
                  type="button"
                  onClick={() => joinMutation.mutate(p.id)}
                  disabled={joinMutation.isPending}
                  aria-label={`${t('add')}: ${p.name}`}
                  className={`${btn.secondary} !h-8 !px-3`}
                >
                  {t('add')}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className={heading}>{t('someoneNew')}</h3>
      <form onSubmit={handleAdd} className="flex gap-2">
        <div className="relative flex-1">
          <label
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full overflow-hidden cursor-pointer border border-stone-900/10"
            style={{ backgroundColor: newColor }}
            title={t('color')}
          >
            <span className="sr-only">{t('color')}</span>
            <input type="color" value={newColor} onChange={(e) => setPickedColor(e.target.value)} className="absolute inset-0 w-full h-full p-0 border-0 opacity-0 cursor-pointer" />
          </label>
          <input
            type="text"
            value={newName}
            onChange={(e) => { setNewName(e.target.value); if (error) setError(null) }}
            placeholder={t('newPlayer')}
            aria-label={t('newPlayer')}
            maxLength={100}
            className={`${inputClass} pl-10`}
          />
        </div>
        <button type="submit" disabled={!newName.trim() || addMutation.isPending} className={btn.primary}>
          {t('add')}
        </button>
      </form>

      <InlineFeedback message={error} tone="error" />

      {deleted.length > 0 && (
        <details className="mt-4">
          <summary className="text-sm text-stone-500 cursor-pointer">{t('deletedPeople', { count: deleted.length })}</summary>
          <ul className="mt-2">
            {deleted.map((p) => (
              <li key={p.id} className="flex items-center gap-3 h-12">
                <Avatar name={p.name} color={p.color} avatarPath={p.avatar_path} size="sm" muted />
                <span className="flex-1 min-w-0 truncate text-stone-500">{p.name}</span>
                <button
                  type="button"
                  onClick={() => restoreMutation.mutate(p.id)}
                  disabled={restoreMutation.isPending}
                  aria-label={`${t('bringBack')}: ${p.name}`}
                  className={`${btn.secondary} !h-8 !px-3`}
                >
                  {t('bringBack')}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && <PersonEditor key={editing.id} person={editing} onClose={() => setEditingId(null)} />}
      {pendingLeave && !pendingLeave.locked && (
        <ConfirmModal
          title={t('leaveSession')}
          message={t('confirmRemovePlayer', { name: pendingLeave.player.name })}
          confirmLabel={t('leave')}
          onConfirm={() => confirmLeave()}
          onClose={() => setPendingLeave(null)}
        />
      )}
      {pendingLeave?.locked && (
        <AdminModal
          description={t('confirmRemovePlayerWithHistory', { name: pendingLeave.player.name })}
          confirmLabel={t('leave')}
          danger
          onVerified={confirmLeave}
          onClose={() => setPendingLeave(null)}
        />
      )}
    </div>
  )
}
