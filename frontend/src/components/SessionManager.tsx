import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, sessionsApi, type Session } from '../api/client'
import { InlineFeedback } from './InlineFeedback'
import { AdminModal } from './AdminModal'
import { ConfirmModal } from './ConfirmModal'
import { getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { X } from 'lucide-react'

const SESSIONS_LIMIT = 5

export function SessionManager({ onSwitched }: { onSwitched?: () => void }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const [newName, setNewName] = useState('')
  const [copyPlayers, setCopyPlayers] = useState(true)
  const [showAll, setShowAll] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pendingDelete, setPendingDelete] = useState<Session | null>(null)

  const { data: sessions = [] } = useQuery({ queryKey: ['sessions'], queryFn: sessionsApi.list })

  const { data: players = [] } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })

  const invalidateAll = () => invalidateGameData(queryClient)

  const createMutation = useMutation({
    mutationFn: sessionsApi.create,
    onSuccess: () => { invalidateAll(); setNewName(''); setError(null); onSwitched?.() },
    onError: (err) => setError(getErrorMessage(err, t('saveError'))),
  })

  const loadMutation = useMutation({
    mutationFn: sessionsApi.load,
    onSuccess: () => { invalidateAll(); setError(null); onSwitched?.() },
    onError: (err) => setError(getErrorMessage(err, t('loadError'))),
  })

  const deleteMutation = useMutation({
    mutationFn: ({ id, code }: { id: number; code?: string }) => sessionsApi.delete(id, code),
    onSuccess: () => { invalidateAll(); setError(null) },
    onError: (err) => setError(getErrorMessage(err, t('deleteError'))),
  })

  const renameMutation = useMutation({
    mutationFn: ({ id, name }: { id: number; name: string }) => sessionsApi.rename(id, name),
    onSuccess: () => { invalidateAll(); setEditingId(null); setError(null) },
    onError: (err) => setError(getErrorMessage(err, t('saveError'))),
  })

  const handleCreate = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (newName.trim() && !createMutation.isPending) createMutation.mutate({ name: newName.trim(), copyPlayers: copyPlayers && players.length > 0 })
  }

  const rename = (s: Session) => {
    const name = editName.trim()
    if (!name || name === s.name) {
      setEditingId(null)
      return
    }
    if (!renameMutation.isPending) renameMutation.mutate({ id: s.id, name })
  }

  const confirmDelete = (code?: string) => {
    if (!pendingDelete) return
    deleteMutation.mutate({ id: pendingDelete.id, code })
    setPendingDelete(null)
  }

  return (
    <div>
      {/* New session input */}
      <form onSubmit={handleCreate} className="flex gap-2 mb-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => { setNewName(e.target.value); if (error) setError(null) }}
          placeholder={t('newSessionName')}
          aria-label={t('newSessionName')}
          maxLength={100}
          className={`${inputClass} flex-1`}
        />
        <button type="submit" disabled={!newName.trim() || createMutation.isPending} className={btn.primary}>
          {t('newSession')}
        </button>
      </form>

      {players.length > 0 && (
        <label className="flex items-center gap-2 min-h-10 mb-2 text-sm text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={copyPlayers}
            onChange={(e) => setCopyPlayers(e.target.checked)}
            className="w-4 h-4 shrink-0 accent-felt"
          />
          <span className="min-w-0 truncate">
            {t('keepPlayers')} <span className="text-stone-500">{players.map((p) => p.name).join(', ')}</span>
          </span>
        </label>
      )}

      {/* Sessions list */}
      <div className="space-y-2">
        {sessions.length === 0 ? (
          <div className="text-center text-stone-400 py-4">{t('noSavedSessions')}</div>
        ) : (
          <>
            {(showAll ? sessions : sessions.slice(0, SESSIONS_LIMIT)).map((s) => (
              <div
                key={s.id}
                className={`flex items-center justify-between gap-3 px-3 py-3 rounded-lg transition-colors ${
                  s.is_active ? 'bg-felt/[0.06] ring-1 ring-felt/25' : 'bg-stone-50 hover:bg-stone-100'
                }`}
              >
                <div className="flex-1 min-w-0">
                  {editingId === s.id ? (
                    <input
                      type="text"
                      value={editName}
                      onChange={e => setEditName(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') rename(s)
                        else if (e.key === 'Escape') { e.stopPropagation(); setEditingId(null) }
                      }}
                      onBlur={() => rename(s)}
                      aria-label={t('rename')}
                      maxLength={100}
                      autoFocus
                      className={`${inputClass} !h-8`}
                    />
                  ) : (
                    <button
                      type="button"
                      className="block max-w-full truncate text-left font-medium hover:text-felt"
                      onClick={() => { setEditingId(s.id); setEditName(s.name) }}
                      title={t('clickToRename')}
                    >
                      {s.name}
                      {s.is_active && <span className="ml-2 text-xs font-medium text-felt">{t('currentSession')}</span>}
                    </button>
                  )}
                  <div className="text-xs text-stone-500">
                    {t('roundCount', { count: s.round_count })} · {new Date(s.created_at).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex gap-2">
                  {!s.is_active && (
                    <button
                      onClick={() => loadMutation.mutate(s.id)}
                      disabled={loadMutation.isPending}
                      className={`${btn.secondary} !h-8 !px-3`}
                    >
                      {t('load')}
                    </button>
                  )}
                  <button
                    onClick={() => setPendingDelete(s)}
                    disabled={deleteMutation.isPending}
                    aria-label={`${t('delete')}: ${s.name}`}
                    className={`${btn.ghost} hover:text-danger`}
                  >
                    <X size={16} strokeWidth={1.5} aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
            {sessions.length > SESSIONS_LIMIT && (
              <button
                onClick={() => setShowAll(!showAll)}
                className="w-full text-center text-sm text-stone-500 hover:text-stone-700 py-2"
              >
                {showAll ? t('showLess') : t('showAll', { count: sessions.length - SESSIONS_LIMIT })}
              </button>
            )}
          </>
        )}
      </div>

      <InlineFeedback message={error} tone="error" />

      {pendingDelete && pendingDelete.round_count === 0 && (
        <ConfirmModal
          title={t('deleteSession')}
          message={t('confirmDeleteSession', { name: pendingDelete.name, count: 0 })}
          confirmLabel={t('delete')}
          onConfirm={() => confirmDelete()}
          onClose={() => setPendingDelete(null)}
        />
      )}
      {pendingDelete && pendingDelete.round_count > 0 && (
        <AdminModal
          description={t('confirmDeleteSession', { name: pendingDelete.name, count: pendingDelete.round_count })}
          confirmLabel={t('delete')}
          danger
          onVerified={confirmDelete}
          onClose={() => setPendingDelete(null)}
        />
      )}
    </div>
  )
}
