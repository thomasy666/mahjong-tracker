import { useState, useEffect, useCallback } from 'react'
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
import { DiceButton } from './DiceRoller'
import { Segmented } from './Segmented'
import { UndoToast } from './UndoToast'
import { winDeltas, type WinSource } from '../lib/payout'
import { usePref } from '../lib/prefs'
import { Lock } from 'lucide-react'
import {
  readRecorderMap,
  writeRecorderMap,
  setRecorderFor,
  clearRecorderFor,
  recorderContextKey,
  type RecorderMap,
} from '../lib/recorderStorage'

const POINT_PRESETS = [1, 2, 4, 8, 16, 32]

/** Everything entered for the round, kept so an undo can put it back. */
interface Entry {
  winner: number | null
  source: WinSource | null
  points: string
  /** Hand-typed score per player; raw text, so partial entries like "-" survive typing. */
  scores: Record<number, string>
}

const EMPTY: Entry = { winner: null, source: null, points: '', scores: {} }

export function ScoreInput() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  // The active session determines which recorder (and which players) apply.
  const { data: activeSession, isPending: sessionLoading } = useQuery({
    queryKey: ['activeSession'],
    queryFn: sessionsApi.active,
  })

  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })

  const [mode, setMode] = usePref('entryMode')
  const [payRule] = usePref('payRule')
  const [entry, setEntry] = useState<Entry>(EMPTY)
  const { scores } = entry
  const [recorded, setRecorded] = useState<{ id: number; number: number; token: string; entry: Entry; mode: typeof mode } | null>(null)
  const dismissUndo = useCallback(() => setRecorded(null), [])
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
    onSuccess: (round) => {
      invalidateGameData(queryClient)
      setRecorded({ id: round.id, number: round.number, token: round.undo_token, entry, mode })
      setEntry(EMPTY)
      setError(null)
    },
    onError: (err) => {
      // Preserve the entered scores so the user can retry.
      setError(getErrorMessage(err, t('saveError')))
    },
  })

  // Undoing puts the entry back, so a slip can be fixed instead of retyped.
  const undoMutation = useMutation({
    mutationFn: (r: NonNullable<typeof recorded>) => roundsApi.undo(r.id, r.token),
    onSuccess: (_, r) => {
      invalidateGameData(queryClient)
      setMode(r.mode)
      setEntry(r.entry)
      setRecorded(null)
      setError(null)
    },
    onError: () => {
      setRecorded(null)
      setError(t('undoFailed'))
    },
  })

  // Choices only count while those players are still at the table.
  const seated = (id: WinSource | null) => players?.some((p) => p.id === id) ?? false
  const winner = seated(entry.winner) ? entry.winner : null
  const source = entry.source === 'self' || seated(entry.source) ? entry.source : null
  const points = Math.max(Number.parseInt(entry.points, 10) || 0, 0)
  const computed = players && winner !== null && source !== null && points > 0
    ? winDeltas(players.map((p) => p.id), winner, source, points, payRule)
    : null

  const deltaOf = (id: number) => {
    if (mode === 'win') return computed?.get(id) ?? 0
    return Number.parseInt(scores[id] ?? '', 10) || 0
  }
  const total = players?.reduce((sum, p) => sum + deltaOf(p.id), 0) ?? 0
  const hasEntries = players?.some((p) => deltaOf(p.id) !== 0) ?? false
  const canClear = mode === 'win' ? winner !== null || entry.points !== '' : hasEntries

  const update = (patch: Partial<Entry>) => {
    setEntry((prev) => ({ ...prev, ...patch }))
    if (error) setError(null)
  }

  const clear = () => update(EMPTY)

  const setScore = (id: number, value: string) => {
    setEntry((prev) => ({ ...prev, scores: { ...prev.scores, [id]: value } }))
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
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-stone-900">
            {roundNumber ? t('roundN', { number: roundNumber }) : t('recordRound')}
          </h2>
          <DiceButton />
        </div>
        {recorderPlayer ? (
          <span className="flex items-center gap-2 text-sm text-stone-500 min-w-0">
            <Lock size={14} strokeWidth={1.5} className="shrink-0" aria-hidden="true" />
            <span className="truncate">{t('recordingAs')}: <span className="font-medium text-stone-900">{recorderPlayer.name}</span></span>
            <button type="button" onClick={() => setShowAdminModal(true)} className={`${btn.ghost} !h-7 -mr-2`}>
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
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 font-medium tabular-nums leading-none">
                <span className={`text-[40px] xl:text-[56px] ${scoreColor(p.score)}`}>{formatSigned(p.score)}</span>
                {/* What this round will do to the total, before it is recorded. */}
                {mode === 'win' && computed && (
                  <span className={`text-xl xl:text-2xl ${scoreColor(deltaOf(p.id))}`}>{formatSigned(deltaOf(p.id))}</span>
                )}
              </div>
              {mode === 'win' ? (
                <WinButton
                  name={p.name}
                  role={winner === null ? 'candidate' : winner === p.id ? 'winner' : source === p.id ? 'discarder' : 'other'}
                  disabled={!canRecord}
                  onClick={() => {
                    if (winner === null) update({ winner: p.id })
                    else if (winner === p.id) update({ winner: null, source: null })
                    else update({ source: source === p.id ? null : p.id })
                  }}
                />
              ) : (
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
                  className={`${inputClass} !h-11 min-w-0 rounded-l-none text-right text-lg tabular-nums font-medium ${scoreColor(deltaOf(p.id))}`}
                  placeholder="0"
                  disabled={!canRecord}
                />
              </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Sum + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-stone-900/[0.08] bg-stone-50/60">
        {mode === 'win' ? (
          <div className="flex flex-wrap items-center gap-2 min-h-10">
            {winner === null ? (
              <span className="text-sm text-stone-500">{canRecord ? t('hintWinner') : t('selectRecorder')}</span>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={source === 'self'}
                  onClick={() => update({ source: source === 'self' ? null : 'self' })}
                  className={source === 'self' ? btn.primary : btn.secondary}
                >
                  {t('selfDrawn')}
                </button>
                {source === null ? (
                  <span className="text-sm text-stone-500">{t('hintSource')}</span>
                ) : (
                  <>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      inputMode="numeric"
                      value={entry.points}
                      onChange={(e) => update({ points: e.target.value })}
                      placeholder={t('points')}
                      aria-label={t('points')}
                      className={`${inputClass} !w-24 text-right tabular-nums font-medium`}
                    />
                    {POINT_PRESETS.map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={points === n}
                        onClick={() => update({ points: String(n) })}
                        className={`min-w-10 h-10 px-2 rounded-lg border text-sm tabular-nums transition-colors ${
                          points === n
                            ? 'bg-stone-900 border-stone-900 text-white'
                            : 'bg-white border-stone-900/10 text-stone-700 hover:bg-stone-100'
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </>
                )}
              </>
            )}
            <InlineFeedback message={error} tone="error" inline />
          </div>
        ) : (
          <span className="text-sm text-stone-500 tabular-nums">
            {t('sum')}{' '}
            <span className={`font-medium ${total === 0 ? (hasEntries ? 'text-up' : 'text-stone-400') : 'text-down'}`}>
              {total > 0 ? `+${total}` : total}
            </span>
            <InlineFeedback message={error} tone="error" inline />
          </span>
        )}
        <div className="flex items-center gap-2 ml-auto">
          {canClear && (
            <button type="button" onClick={clear} className={btn.ghost}>
              {t('clear')}
            </button>
          )}
          <Segmented
            label={t('entryMode')}
            value={mode}
            onChange={(next) => { setMode(next); clear() }}
            options={[{ value: 'win', label: t('winMode') }, { value: 'manual', label: t('manualMode') }]}
          />
          {mode === 'manual' && (
            <button type="button" onClick={autoBalance} disabled={!canBalance} className={btn.secondary}>
              {t('balance')}
            </button>
          )}
          <button
            type="submit"
            disabled={total !== 0 || !hasEntries || mutation.isPending || !canRecord}
            className={btn.primary}
          >
            {t('submit')}
          </button>
        </div>
      </div>

      {recorded && (
        <UndoToast
          key={recorded.id}
          message={t('roundRecorded', { number: recorded.number })}
          pending={undoMutation.isPending}
          onUndo={() => undoMutation.mutate(recorded)}
          onExpire={dismissUndo}
        />
      )}
      {showAdminModal && (
        <AdminModal onVerified={unlockRecorder} onClose={() => setShowAdminModal(false)} />
      )}
    </form>
  )
}

interface WinButtonProps {
  name: string
  role: 'candidate' | 'winner' | 'discarder' | 'other'
  disabled: boolean
  onClick: () => void
}

/** One tap per column: first marks the winner, then who discarded the winning tile. */
function WinButton({ name, role, disabled, onClick }: WinButtonProps) {
  const { t } = useTranslation()
  const label = t(role === 'candidate' ? 'won' : role === 'winner' ? 'winner' : 'discarded')
  const look = {
    candidate: 'bg-white border-stone-900/10 text-stone-800 hover:bg-stone-100',
    winner: 'bg-felt border-felt text-[#fff]',
    discarder: 'bg-down/10 border-down text-down',
    other: 'bg-white border-stone-900/10 text-stone-500 hover:bg-stone-100 hover:text-stone-800',
  }[role]
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={role === 'winner' || role === 'discarder'}
      aria-label={`${label}: ${name}`}
      className={`mt-4 w-full h-12 rounded-lg border text-sm font-medium transition-colors active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none ${look}`}
    >
      {label}
    </button>
  )
}
