import { useState, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, type Player } from '../api/client'
import { AdminModal } from './AdminModal'
import { ConfirmModal } from './ConfirmModal'
import { InlineFeedback } from './InlineFeedback'
import { Avatar } from './Avatar'
import { getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { Check, X } from 'lucide-react'

const MAX_AVATAR_BYTES = 5 * 1024 * 1024
// Player identity colors: deep enough for a white initial on top.
const PALETTE = ['#b91c1c', '#c2410c', '#a16207', '#15803d', '#0f766e', '#1d4ed8', '#4338ca', '#7e22ce', '#be185d', '#57534e']

/** Removal of a player: plain confirm when they have no rounds, admin code when they do. */
type PendingDelete = { player: Player; locked: boolean } | null

export function PlayerManager() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState(PALETTE[5])
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [pendingDelete, setPendingDelete] = useState<PendingDelete>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({})
  // Color pickers fire continuously while dragging: preview locally, save once settled.
  const [colorDrafts, setColorDrafts] = useState<Record<number, string>>({})
  const colorTimers = useRef<Record<number, ReturnType<typeof setTimeout>>>({})

  const onSuccess = () => { invalidateGameData(queryClient); setError(null) }

  const addMutation = useMutation({
    mutationFn: () => playersApi.create(newName.trim(), newColor),
    onSuccess: () => {
      onSuccess()
      setNewName('')
      // Suggest a different color for the next player.
      setNewColor((c) => PALETTE[(PALETTE.indexOf(c) + 1) % PALETTE.length] ?? PALETTE[0])
    },
    onError: (err) => setError(getErrorMessage(err, t('saveError'))),
  })

  const deleteMutation = useMutation({
    mutationFn: ({ id, code }: { id: number; code?: string }) => playersApi.delete(id, code),
    onSuccess,
    onError: (err) => setError(getErrorMessage(err, t('deleteError'))),
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, ...data }: { id: number; name?: string; color?: string }) => playersApi.update(id, data),
    onSuccess: () => { onSuccess(); setEditingId(null) },
    onError: (err) => setError(getErrorMessage(err, t('saveError'))),
  })

  const avatarMutation = useMutation({
    mutationFn: ({ id, file }: { id: number; file: File }) => playersApi.uploadAvatar(id, file),
    onSuccess,
    onError: (err) => setError(getErrorMessage(err, t('uploadError'))),
  })

  const requestDelete = async (player: Player) => {
    try {
      setPendingDelete({ player, locked: await playersApi.isLocked(player.id) })
    } catch (err) {
      setError(getErrorMessage(err, t('deleteError')))
    }
  }

  const confirmDelete = (code?: string) => {
    if (!pendingDelete) return
    deleteMutation.mutate({ id: pendingDelete.player.id, code })
    setPendingDelete(null)
  }

  const changeColor = (id: number, color: string) => {
    setColorDrafts((d) => ({ ...d, [id]: color }))
    clearTimeout(colorTimers.current[id])
    colorTimers.current[id] = setTimeout(() => {
      updateMutation.mutate(
        { id, color },
        {
          onSettled: () => setColorDrafts((d) => {
            const next = { ...d }
            delete next[id]
            return next
          }),
        },
      )
    }, 400)
  }

  const saveEdit = (player: Player) => {
    const name = editName.trim()
    if (!name || name === player.name) {
      setEditingId(null)
      return
    }
    if (!updateMutation.isPending) updateMutation.mutate({ id: player.id, name })
  }

  const handleFileChange = (id: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = '' // allow re-selecting the same file later
    if (!file) return
    if (file.size > MAX_AVATAR_BYTES) {
      setError(t('avatarTooLarge'))
      return
    }
    avatarMutation.mutate({ id, file })
  }

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault()
    if (newName.trim() && !addMutation.isPending) addMutation.mutate()
  }

  return (
    <div>
      {players?.length === 0 && <p className="mb-3 text-sm text-stone-400">{t('noPlayers')}</p>}

      <ul className="mb-6">
        {players?.map((p) => (
          <li key={p.id} className="flex items-center gap-3 h-12 rounded-lg px-2 -mx-2 hover:bg-stone-50 transition-colors">
            <input
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="hidden"
              ref={(el) => { fileInputRefs.current[p.id] = el }}
              onChange={(e) => handleFileChange(p.id, e)}
            />
            <button
              type="button"
              onClick={() => fileInputRefs.current[p.id]?.click()}
              title={t(p.avatar_path ? 'clickToChangeAvatar' : 'clickToAddAvatar')}
              aria-label={`${t(p.avatar_path ? 'clickToChangeAvatar' : 'clickToAddAvatar')}: ${p.name}`}
              className="rounded-full hover:ring-2 ring-felt/40 transition-shadow"
            >
              <Avatar name={p.name} color={p.color} avatarPath={p.avatar_path} size="sm" />
            </button>

            {editingId === p.id ? (
              <>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveEdit(p)
                    if (e.key === 'Escape') { e.stopPropagation(); setEditingId(null) }
                  }}
                  aria-label={t('rename')}
                  maxLength={100}
                  className={`${inputClass} !h-8 text-sm flex-1`}
                  autoFocus
                />
                <button onClick={() => saveEdit(p)} aria-label={t('save')} className={`${btn.ghost} text-up`}><Check size={16} strokeWidth={1.5} aria-hidden="true" /></button>
                <button onClick={() => setEditingId(null)} aria-label={t('cancel')} className={btn.ghost}><X size={16} strokeWidth={1.5} aria-hidden="true" /></button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className="flex-1 min-w-0 text-left truncate hover:text-felt"
                  onClick={() => { setEditingId(p.id); setEditName(p.name) }}
                  title={t('clickToRename')}
                >
                  {p.name}
                </button>
                <label className="relative overflow-hidden w-5 h-5 rounded-full cursor-pointer border border-stone-900/10 shrink-0" style={{ backgroundColor: colorDrafts[p.id] ?? p.color }} title={t('color')}>
                  <span className="sr-only">{t('color')}: {p.name}</span>
                  <input
                    type="color"
                    value={colorDrafts[p.id] ?? p.color}
                    onChange={(e) => changeColor(p.id, e.target.value)}
                    className="absolute inset-0 w-full h-full p-0 border-0 opacity-0 cursor-pointer"
                  />
                </label>
                <button
                  onClick={() => requestDelete(p)}
                  aria-label={`${t('remove')}: ${p.name}`}
                  className={`${btn.ghost} hover:text-danger`}
                >
                  <X size={16} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      <form onSubmit={handleAdd} className="flex gap-2">
        <div className="relative flex-1">
          <label
            className="absolute left-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full overflow-hidden cursor-pointer border border-stone-900/10"
            style={{ backgroundColor: newColor }}
            title={t('color')}
          >
            <span className="sr-only">{t('color')}</span>
            <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} className="absolute inset-0 w-full h-full p-0 border-0 opacity-0 cursor-pointer" />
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

      {pendingDelete && !pendingDelete.locked && (
        <ConfirmModal
          title={t('removePlayer')}
          message={t('confirmRemovePlayer', { name: pendingDelete.player.name })}
          confirmLabel={t('remove')}
          onConfirm={() => confirmDelete()}
          onClose={() => setPendingDelete(null)}
        />
      )}
      {pendingDelete?.locked && (
        <AdminModal
          description={t('confirmRemovePlayerWithHistory', { name: pendingDelete.player.name })}
          confirmLabel={t('remove')}
          danger
          onVerified={confirmDelete}
          onClose={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
