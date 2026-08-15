import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi, sessionsApi } from '../api/client'
import { AdminModal } from './AdminModal'
import { InlineFeedback } from './InlineFeedback'
import { getErrorMessage } from '../api/errors'
import {
  readRecorderMap,
  writeRecorderMap,
  setRecorderFor,
  clearRecorderFor,
  recorderContextKey,
  type RecorderMap,
} from '../lib/recorderStorage'

export function ScoreInput() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  // The active session determines which recorder (and which players) apply.
  const { data: activeSession, isPending: sessionLoading } = useQuery({
    queryKey: ['activeSession'],
    queryFn: sessionsApi.active,
  })

  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })

  const [scores, setScores] = useState<Record<number, number>>({})
  // Full versioned recorder map (session context -> player id), parsed once.
  const [recorderMap, setRecorderMap] = useState<RecorderMap>(() => readRecorderMap())
  const [showAdminModal, setShowAdminModal] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Which session context we are currently recording in.
  const contextKey = recorderContextKey(activeSession?.id ?? null)

  // The stored recorder for this context, only trusted once the session is known.
  const storedRecorderId = sessionLoading ? undefined : recorderMap[contextKey]

  // A recorder is only valid if it actually exists in the current session's players.
  const recorderPlayer = players?.find((p) => p.id === storedRecorderId) ?? null

  // Score entry is allowed only when we know the session and have a valid recorder.
  const canRecord = !sessionLoading && recorderPlayer !== null

  // Recorder selection is available once the session and player list are known.
  const canManageRecorder = !sessionLoading && !!players

  // Hygiene: if a stored recorder no longer exists in this session, drop it from
  // localStorage (external-system sync). This must NOT call setRecorderMap — the
  // UI already derives as unlocked, and the next lock/unlock handler updates state.
  useEffect(() => {
    if (sessionLoading || !players) return
    const storedId = recorderMap[contextKey]
    if (storedId == null) return
    if (players.some((p) => p.id === storedId)) return // still valid
    const current = readRecorderMap()
    if (current[contextKey] == null) return // already cleaned up
    writeRecorderMap(clearRecorderFor(current, contextKey))
  }, [sessionLoading, players, recorderMap, contextKey])

  const lockRecorder = (id: number) => {
    if (!canManageRecorder) return
    const nextMap = setRecorderFor(recorderMap, contextKey, id)
    setRecorderMap(nextMap)
    writeRecorderMap(nextMap)
  }

  const unlockRecorder = () => {
    if (!canManageRecorder) return
    const nextMap = clearRecorderFor(recorderMap, contextKey)
    setRecorderMap(nextMap)
    writeRecorderMap(nextMap)
    setShowAdminModal(false)
  }

  const mutation = useMutation({
    mutationFn: (data: { player_id: number; delta: number }[]) =>
      roundsApi.create(data, recorderPlayer?.id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['standings'] })
      queryClient.invalidateQueries({ queryKey: ['rounds'] })
      queryClient.invalidateQueries({ queryKey: ['statistics'] })
      // Round counts change, so refresh session lists too.
      queryClient.invalidateQueries({ queryKey: ['sessions'] })
      queryClient.invalidateQueries({ queryKey: ['activeSession'] })
      setScores({})
      setError(null)
    },
    onError: (err) => {
      // Preserve the entered scores so the user can retry.
      setError(getErrorMessage(err, t('saveError')))
    },
  })

  const total = Object.values(scores).reduce((a, b) => a + (b || 0), 0)

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canRecord) return
    if (total !== 0) {
      setError(t('sumMustBeZero'))
      return
    }
    const data = Object.entries(scores)
      .filter(([, v]) => v !== 0)
      .map(([id, delta]) => ({ player_id: Number(id), delta }))
    if (data.length === 0) return
    setError(null)
    mutation.mutate(data)
  }

  const autoBalance = () => {
    if (!canRecord || !players) return
    const nonZero = Object.entries(scores).filter(([, v]) => v !== 0)
    if (nonZero.length === 0) return
    const remaining = players.find((p) => !(p.id in scores) || scores[p.id] === 0)
    if (remaining) {
      setScores({ ...scores, [remaining.id]: -total })
    }
  }

  return (
    <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow p-4">
      <h2 className="text-xl font-bold mb-4">{t('recordRound')}</h2>

      {/* Recorder Lock Section */}
      <div className="mb-4 p-3 bg-gray-50 rounded-lg">
        {recorderPlayer ? (
          <div className="flex items-center justify-between">
            <span className="text-sm">
              🔒 {t('recordingAs')}: <strong>{recorderPlayer.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => setShowAdminModal(true)}
              className="text-xs px-2 py-1 bg-gray-200 rounded hover:bg-gray-300"
            >
              {t('unlock')}
            </button>
          </div>
        ) : (
          <div>
            <label className="text-sm text-gray-600 block mb-2">{t('selectRecorder')}</label>
            <div className="flex flex-wrap gap-2">
              {players?.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => lockRecorder(p.id)}
                  disabled={!canManageRecorder}
                  className="px-3 py-1 bg-white border border-[#E5E5EA] rounded-lg hover:bg-gray-50 text-sm disabled:opacity-50"
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="space-y-3">
        {players?.map((p) => (
          <div key={p.id} className="flex items-center gap-3">
            <span className="w-24 truncate">{p.name}</span>
            <input
              type="number"
              value={scores[p.id] || ''}
              onChange={(e) => {
                setScores({ ...scores, [p.id]: Number(e.target.value) || 0 })
                if (error) setError(null)
              }}
              className="flex-1 border rounded px-3 py-2"
              placeholder="0"
              disabled={!canRecord}
            />
          </div>
        ))}
      </div>
      <div className="mt-4 flex items-center justify-between">
        <span className={`font-bold ${total === 0 ? 'text-green-600' : 'text-red-600'}`}>
          {t('sum')}: {total}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={autoBalance} disabled={!canRecord} className="px-4 py-2 bg-white border border-[#E5E5EA] rounded-lg hover:bg-gray-50 disabled:opacity-50">
            {t('balance')}
          </button>
          <button
            type="submit"
            disabled={total !== 0 || mutation.isPending || !canRecord}
            className="px-4 py-2 bg-[#1C1C1E] text-white rounded-lg hover:opacity-90 disabled:opacity-50"
          >
            {t('submit')}
          </button>
        </div>
      </div>

      <InlineFeedback message={error} tone="error" />

      {showAdminModal && (
        <AdminModal onVerified={unlockRecorder} onClose={() => setShowAdminModal(false)} />
      )}
    </form>
  )
}
