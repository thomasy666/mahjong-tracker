import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi, sessionsApi } from '../api/client'
import { AdminModal } from './AdminModal'
import { InlineFeedback } from './InlineFeedback'
import { getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { formatSigned, scoreColor } from '../lib/format'
import { Avatar } from './Avatar'
import { RankTile } from './RankTile'
import { Lock } from 'lucide-react'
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

  // Raw input text per player, so partial entries like "-" survive typing.
  const [scores, setScores] = useState<Record<number, string>>({})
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
      invalidateGameData(queryClient)
      setScores({})
      setError(null)
    },
    onError: (err) => {
      // Preserve the entered scores so the user can retry.
      setError(getErrorMessage(err, t('saveError')))
    },
  })

  const deltaOf = (id: number) => {
    const n = Number.parseInt(scores[id] ?? '', 10)
    return Number.isNaN(n) ? 0 : n
  }
  const total = players?.reduce((sum, p) => sum + deltaOf(p.id), 0) ?? 0
  const hasEntries = players?.some((p) => deltaOf(p.id) !== 0) ?? false

  const setScore = (id: number, value: string) => {
    setScores((prev) => ({ ...prev, [id]: value }))
    if (error) setError(null)
  }

  const flipSign = (id: number) => {
    const raw = (scores[id] ?? '').trim()
    if (!raw || raw === '0') return
    setScore(id, raw.startsWith('-') ? raw.slice(1) : `-${raw}`)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canRecord || !players) return
    if (total !== 0) {
      setError(t('sumMustBeZero'))
      return
    }
    const data = players
      .map((p) => ({ player_id: p.id, delta: deltaOf(p.id) }))
      .filter((s) => s.delta !== 0)
    if (data.length === 0) return
    setError(null)
    mutation.mutate(data)
  }

  // Put the balancing amount on the first player who has no score yet.
  const emptyPlayer = players?.find((p) => deltaOf(p.id) === 0)
  const canBalance = canRecord && hasEntries && total !== 0 && !!emptyPlayer
  const autoBalance = () => {
    if (!canBalance || !emptyPlayer) return
    setScore(emptyPlayer.id, String(-total))
  }

  // Columns stay in seat order while typing; the rank tile shows the standing.
  const ranks = new Map(
    [...(players ?? [])].sort((a, b) => b.score - a.score).map((p, i) => [p.id, i + 1]),
  )
  const roundNumber = activeSession ? activeSession.round_count + 1 : null

  return (
    <form onSubmit={handleSubmit} className="shrink-0 bg-white rounded-xl border border-stone-900/[0.08] overflow-hidden">
      {/* Round + recorder */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 min-h-12 px-4 py-2 border-b border-stone-900/[0.08]">
        <h2 className="text-sm font-semibold text-stone-900">
          {roundNumber ? t('roundN', { number: roundNumber }) : t('recordRound')}
        </h2>
        {recorderPlayer ? (
          <span className="flex items-center gap-2 text-sm text-stone-500 min-w-0">
            <Lock size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{t('recordingAs')}: <span className="font-medium text-stone-900">{recorderPlayer.name}</span></span>
            <button type="button" onClick={() => setShowAdminModal(true)} className={`${btn.ghost} h-7 -mr-2`}>
              {t('unlock')}
            </button>
          </span>
        ) : players?.length ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-stone-500">{t('selectRecorder')}</span>
            {players.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => lockRecorder(p.id)}
                disabled={!canManageRecorder}
                className="h-7 px-2.5 rounded-md border border-stone-900/10 bg-white text-stone-800 hover:bg-stone-100 transition-colors disabled:opacity-50"
              >
                {p.name}
              </button>
            ))}
          </span>
        ) : null}
      </div>

      {!players?.length ? (
        <p className="px-4 py-8 text-sm text-stone-500 text-center">{t('noPlayers')}</p>
      ) : (
        <div
          className="grid grid-cols-2 md:grid-cols-[repeat(var(--cols),minmax(0,1fr))] gap-px bg-stone-900/[0.08]"
          style={{ '--cols': players.length } as React.CSSProperties}
        >
          {players.map((p) => (
            <div key={p.id} className="bg-white p-4">
              <div className="flex items-center gap-2 min-w-0">
                <RankTile rank={ranks.get(p.id) ?? 0} />
                <Avatar name={p.name} color={p.color} avatarPath={p.avatar_path} size="sm" />
                <label htmlFor={`score-${p.id}`} className="truncate text-sm font-medium text-stone-800">{p.name}</label>
              </div>
              <div className={`mt-3 text-[40px] xl:text-[56px] leading-none font-medium tabular-nums ${scoreColor(p.score)}`}>
                {formatSigned(p.score)}
              </div>
              <div className="mt-4 flex">
                <button
                  type="button"
                  onClick={() => flipSign(p.id)}
                  disabled={!canRecord}
                  aria-label={t('flipSign', { name: p.name })}
                  className="w-10 h-11 shrink-0 rounded-l-lg border border-r-0 border-stone-900/10 bg-stone-50 text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors disabled:opacity-40"
                >
                  ±
                </button>
                <input
                  id={`score-${p.id}`}
                  type="number"
                  step="1"
                  inputMode="numeric"
                  value={scores[p.id] ?? ''}
                  onChange={(e) => setScore(p.id, e.target.value)}
                  className={`${inputClass} h-11 min-w-0 rounded-l-none text-right text-lg tabular-nums font-medium ${scoreColor(deltaOf(p.id))}`}
                  placeholder="0"
                  disabled={!canRecord}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Sum + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-stone-900/[0.08] bg-stone-50/60">
        <span className="text-sm text-stone-500 tabular-nums">
          {t('sum')}{' '}
          <span className={`font-medium ${total === 0 ? (hasEntries ? 'text-up' : 'text-stone-400') : 'text-down'}`}>
            {total > 0 ? `+${total}` : total}
          </span>
          <InlineFeedback message={error} tone="error" inline />
        </span>
        <div className="flex items-center gap-2">
          {hasEntries && (
            <button type="button" onClick={() => { setScores({}); setError(null) }} className={btn.ghost}>
              {t('clear')}
            </button>
          )}
          <button type="button" onClick={autoBalance} disabled={!canBalance} className={btn.secondary}>
            {t('balance')}
          </button>
          <button
            type="submit"
            disabled={total !== 0 || !hasEntries || mutation.isPending || !canRecord}
            className={btn.primary}
          >
            {t('submit')}
          </button>
        </div>
      </div>

      {showAdminModal && (
        <AdminModal onVerified={unlockRecorder} onClose={() => setShowAdminModal(false)} />
      )}
    </form>
  )
}
