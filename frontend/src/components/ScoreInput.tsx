import { useState, useEffect, useCallback } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi, sessionsApi, type WinGuess } from '../api/client'
import { AdminModal } from './AdminModal'
import { InlineFeedback } from './InlineFeedback'
import { getErrorMessage } from '../api/errors'
import { invalidateGameData } from '../lib/queries'
import { btn, inputClass } from '../lib/buttons'
import { formatSigned, scoreColor } from '../lib/format'
import { PhotoButton } from './PhotoButton'
import { RankTile } from './RankTile'
import { DiceButton } from './DiceRoller'
import { Segmented } from './Segmented'
import { UndoToast } from './UndoToast'
import { HandPicker } from './HandPicker'
import { SayWin } from './SayWin'
import { RoundEvents } from './RoundEvents'
import { handPoints, playRound, type HandCounts, type RoundEvent, type Source } from '../lib/round'
import { useHandName, useRules } from '../lib/rules'
import { useReactions } from '../lib/motion'
import { useNewLeader } from '../hooks/useNewLeader'
import { useBigHand } from '../hooks/useBigHand'
import { CountUp } from './CountUp'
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

/** Players at a mahjong table. */
const SEATS = 4
const PAYMENT_PRESETS = [1, 2, 3, 4]

/** The win or payment being entered, plus any hand-typed scores. */
interface Entry {
  kind: RoundEvent['kind']
  /** Who won, or who gets paid. */
  player: number | null
  source: Source | null
  hands: HandCounts
  /** Typed points; null while they follow from the hand. */
  points: string | null
  /** Hand-typed score per player; raw text, so partial entries like "-" survive typing. */
  scores: Record<number, string>
}

const EMPTY: Entry = { kind: 'win', player: null, source: null, hands: {}, points: null, scores: {} }

export function ScoreInput() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()

  // The active session determines which recorder (and which players) apply.
  const { data: activeSession, isPending: sessionLoading } = useQuery({
    queryKey: ['activeSession'],
    queryFn: sessionsApi.active,
  })

  // Which session context we are currently recording in.
  const contextKey = recorderContextKey(activeSession?.id ?? null)

  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })

  const [mode, setMode] = usePref('entryMode')
  const { data: rules } = useRules()
  const handName = useHandName()
  const animate = useReactions()
  const { data: rounds } = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const newLeader = useNewLeader(rounds)
  const { data: serverDraft } = useQuery({
    queryKey: ['draft', contextKey],
    queryFn: roundsApi.draft,
    enabled: !sessionLoading,
  })
  const [entry, setEntry] = useState<Entry>(EMPTY)
  const { scores } = entry
  const [recorded, setRecorded] = useState<{ id: number; number: number; token: string; entry: Entry; events: RoundEvent[]; mode: typeof mode } | null>(null)
  const dismissUndo = useCallback(() => setRecorded(null), [])
  // Full versioned recorder map (session context -> player id), parsed once.
  const [recorderMap, setRecorderMap] = useState<RecorderMap>(() => readRecorderMap())
  const [showAdminModal, setShowAdminModal] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // A big hand added to the shared draft; `key` restarts the banner when another follows.
  const bigHand = useBigHand(serverDraft, contextKey)

  // Wins and payments of the round being played. Anyone removed meanwhile drops out.
  const seated = (id: number) => players?.some((p) => p.id === id) ?? false
  const events = (serverDraft ?? []).filter((e) => seated(e.player) && (e.source === 'all' || seated(e.source)))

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

  const draftMutation = useMutation({
    mutationFn: roundsApi.saveDraft,
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: ['draft', contextKey] })
      const previous = queryClient.getQueryData<RoundEvent[]>(['draft', contextKey])
      queryClient.setQueryData(['draft', contextKey], next)
      return { previous }
    },
    onError: (err, _, context) => {
      if (context?.previous !== undefined) queryClient.setQueryData(['draft', contextKey], context.previous)
      setError(getErrorMessage(err, t('saveError')))
    },
    onSuccess: (saved) => {
      queryClient.setQueryData(['draft', contextKey], saved)
    },
  })

  const mutation = useMutation({
    mutationFn: (data: { player_id: number; delta: number }[]) =>
      roundsApi.create(data, recorderPlayer?.id, mode === 'win' ? events : undefined),
    onSuccess: (round) => {
      queryClient.setQueryData(['draft', contextKey], [])
      invalidateGameData(queryClient)
      setRecorded({ id: round.id, number: round.number, token: round.undo_token, entry, events, mode })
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
      if (r.events.length > 0) draftMutation.mutate(r.events)
      setRecorded(null)
      setError(null)
    },
    onError: () => {
      setRecorded(null)
      setError(t('undoFailed'))
    },
  })

  const ids = players?.map((p) => p.id) ?? []
  const payRule = rules?.pay_rule ?? 'discarder'
  const soFar = playRound(ids, events, payRule)
  const roundOver = ids.length > 1 && soFar.out.length >= ids.length - 1

  // Choices only count while those players are still at the table.
  const player = entry.player !== null && seated(entry.player) ? entry.player : null
  const source = entry.source === 'all' || (entry.source !== null && seated(entry.source)) ? entry.source : null
  const entering = mode === 'win' && (player !== null || entry.kind === 'payment')
  const typedPoints = Math.max(Number.parseInt(entry.points ?? '', 10) || 0, 0)
  const points = entry.kind === 'win' && entry.points === null && rules
    ? handPoints(rules, entry.hands, source === 'all')
    : typedPoints
  const pending: RoundEvent | null = entering && rules && player !== null && source !== null && points > 0
    ? {
        kind: entry.kind, player, source, points,
        hands: rules.hands
          .filter((h) => entry.hands[h.id] > 0)
          .map((h) => ({ id: h.id, name: h.name, count: entry.hands[h.id] })),
      }
    : null
  // Includes the win being entered, to show its effect before it is recorded.
  const computed = pending ? playRound(ids, [...events, pending], payRule).deltas : soFar.deltas

  const deltaOf = (id: number) => {
    if (mode === 'win') return computed.get(id) ?? 0
    return Number.parseInt(scores[id] ?? '', 10) || 0
  }
  const total = players?.reduce((sum, p) => sum + deltaOf(p.id), 0) ?? 0
  const hasEntries = players?.some((p) => deltaOf(p.id) !== 0) ?? false
  const canClear = mode === 'win' ? entering : hasEntries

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

  // A spoken win only fills in the buttons; it still has to be checked and recorded.
  const fillIn = (guess: WinGuess) => {
    if (soFar.out.includes(guess.player)) {
      setError(t('alreadyOut', { name: players?.find((p) => p.id === guess.player)?.name }))
      return
    }
    const payer = typeof guess.source === 'number' && soFar.out.includes(guess.source) ? null : guess.source
    update({ ...EMPTY, player: guess.player, source: payer, hands: guess.hands })
  }

  // Switching to typing by hand starts from what the round's wins came to.
  const changeMode = (next: typeof mode) => {
    const scores = Object.fromEntries([...soFar.deltas].filter(([, d]) => d !== 0).map(([id, d]) => [id, String(d)]))
    setMode(next)
    update({ ...EMPTY, scores: next === 'manual' ? scores : {} })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!canRecord || !players || mutation.isPending) return
    if (entering) {
      if (!pending) return
      draftMutation.mutate([...events, pending])
      update(EMPTY)
      return
    }
    if (total !== 0) {
      setError(t('sumMustBeZero'))
      return
    }
    const data = players
      .map((p) => ({ player_id: p.id, delta: deltaOf(p.id) }))
      // Breaking even is a round played too. With more than four, someone sat out.
      .filter((s) => s.delta !== 0 || players.length <= SEATS)
    if (!hasEntries) return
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
  const hint = entry.kind === 'payment' ? 'hintPaid' : roundOver ? 'hintRoundOver' : events.length > 0 ? 'hintNextWin' : 'hintWinner'
  const roundNumber = activeSession ? activeSession.round_count + 1 : null

  return (
    <form onSubmit={handleSubmit} className="relative shrink-0 bg-white rounded-xl border border-stone-900/[0.08] overflow-hidden">
      {/* Passes taps through, so the next win can be entered at once. */}
      <div role="status" className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center px-4">
        {animate && bigHand && (() => {
          const name = players?.find((p) => p.id === bigHand.event.player)?.name ?? ''
          const title = bigHand.event.hands.map((h) => handName(h)).join(t('listSeparator')) || t('bigHand')
          const detail = `${name} · ${t('pointCount', { count: bigHand.event.points })}`
          return (
            <p key={bigHand.key} className="react-pop rounded-xl bg-felt px-6 py-3 text-center text-[#fff] shadow-lg">
              <span className="block text-xl font-semibold">{title}</span>
              <span className="block text-sm tabular-nums">{detail}</span>
            </p>
          )
        })()}
        {animate && newLeader !== null && (
          <span className="sr-only">{t('takesLead', { name: players?.find((p) => p.id === newLeader)?.name })}</span>
        )}
      </div>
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
          key={activeSession?.id}
          className="grid grid-cols-2 md:grid-cols-[repeat(var(--cols),minmax(0,1fr))] gap-px bg-stone-900/[0.08]"
          style={{ '--cols': players.length } as React.CSSProperties}
        >
          {players.map((p) => (
            <div key={p.id} className="relative bg-white p-4">
              {/* In the card's padding, so it never pushes the name off a narrow card. */}
              {animate && newLeader === p.id && (
                <span aria-hidden="true" className="react-pop absolute inset-x-0 top-0 bg-felt text-center text-[11px] leading-4 text-[#fff]">
                  {t('leads')}
                </span>
              )}
              <div className="flex items-center gap-2 min-w-0">
                <RankTile rank={ranks.get(p.id) ?? 0} />
                <PhotoButton name={p.name} color={p.color} avatarPath={p.avatar_path} />
                <label htmlFor={`score-${p.id}`} className="truncate text-sm font-medium text-stone-800">{p.name}</label>
              </div>
              <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2 font-medium tabular-nums leading-none">
                <CountUp value={p.score} animate={animate} className="text-[40px] xl:text-[56px]" />
                {/* What this round will do to the total, before it is recorded. */}
                {mode === 'win' && (pending || events.length > 0) && (
                  <span className={`text-xl xl:text-2xl ${scoreColor(deltaOf(p.id))}`}>{formatSigned(deltaOf(p.id))}</span>
                )}
              </div>
              {mode === 'win' ? (
                <WinButton
                  name={p.name}
                  kind={entry.kind}
                  role={player === p.id ? 'winner' : source === p.id ? 'discarder' : player === null ? 'candidate' : 'other'}
                  place={entry.kind === 'win' ? soFar.out.indexOf(p.id) + 1 : 0}
                  disabled={!canRecord || (entry.kind === 'win' && roundOver)}
                  onClick={() => {
                    if (player === null) update({ player: p.id })
                    else if (player === p.id) update({ player: null, source: null })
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

      {mode === 'win' && events.length > 0 && (
        <RoundEvents
          events={events}
          nameOf={(id) => players?.find((p) => p.id === id)?.name ?? ''}
          onRemove={canRecord ? (i) => draftMutation.mutate(events.filter((_, j) => j !== i)) : undefined}
        />
      )}

      {/* Built up step by step: who paid, then what was in the hand. */}
      {mode === 'win' && entry.kind === 'win' && player !== null && source !== null && !!rules?.hands.length && (
        <div className="px-4 py-3 border-t border-stone-900/[0.08]">
          <HandPicker hands={rules.hands} counts={entry.hands} onChange={(hands) => update({ hands, points: null })} />
        </div>
      )}

      {/* Sum + actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-stone-900/[0.08] bg-stone-50/60">
        {mode === 'win' ? (
          <div className="flex flex-wrap items-center gap-2 min-h-10">
            {player === null ? (
              <>
                <span className="text-sm text-stone-500">{canRecord ? t(hint) : t('selectRecorder')}</span>
                {canRecord && !entering && (
                  <button type="button" onClick={() => update({ kind: 'payment' })} className={btn.ghost}>
                    {t('extraPayment')}
                  </button>
                )}
                {canRecord && !entering && !roundOver && <SayWin onUnderstood={fillIn} />}
              </>
            ) : (
              <>
                <button
                  type="button"
                  aria-pressed={source === 'all'}
                  onClick={() => update({ source: source === 'all' ? null : 'all' })}
                  className={source === 'all' ? btn.primary : btn.secondary}
                >
                  {t(entry.kind === 'win' ? 'selfDrawn' : 'everyonePays')}
                </button>
                {source === null ? (
                  <span className="text-sm text-stone-500">{t(entry.kind === 'win' ? 'hintSource' : 'hintPayer')}</span>
                ) : (
                  <>
                    <label className="flex items-center gap-2 text-sm text-stone-500">
                      {t('points')}
                      <input
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={entry.points ?? (points > 0 ? points : '')}
                        onChange={(e) => update({ points: e.target.value })}
                        className={`${inputClass} !w-20 text-right tabular-nums font-medium`}
                      />
                    </label>
                    {entry.kind === 'payment' && PAYMENT_PRESETS.map((n) => (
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
              {t(mode === 'win' ? 'cancel' : 'clear')}
            </button>
          )}
          <Segmented
            label={t('entryMode')}
            value={mode}
            onChange={changeMode}
            options={[{ value: 'win', label: t('winMode') }, { value: 'manual', label: t('manualMode') }]}
          />
          {mode === 'manual' && (
            <button type="button" onClick={autoBalance} disabled={!canBalance} className={btn.secondary}>
              {t('balance')}
            </button>
          )}
          {entering ? (
            <button type="submit" disabled={!pending || !canRecord} className={btn.primary}>
              {t(entry.kind === 'win' ? 'recordWin' : 'recordPayment')}
            </button>
          ) : (
            <button
              type="submit"
              disabled={total !== 0 || !hasEntries || mutation.isPending || !canRecord}
              className={mode === 'win' && !roundOver ? btn.secondary : btn.primary}
            >
              {t(mode === 'manual' ? 'submit' : roundOver ? 'finishRound' : 'outOfTiles')}
            </button>
          )}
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
  kind: RoundEvent['kind']
  role: 'candidate' | 'winner' | 'discarder' | 'other'
  /** 1 for the round's first winner and so on; 0 while still playing. */
  place: number
  disabled: boolean
  onClick: () => void
}

/** One tap per column: first who won (or gets paid), then who discarded (or pays). */
function WinButton({ name, kind, role, place, disabled, onClick }: WinButtonProps) {
  const { t } = useTranslation()
  if (place > 0) {
    return (
      <p className="mt-4 h-12 flex items-center justify-center rounded-lg bg-stone-100 text-sm font-medium text-stone-500">
        {t(place <= 3 ? `place${place}` : 'placeN')}
      </p>
    )
  }
  const label = kind === 'payment'
    ? t(role === 'candidate' || role === 'winner' ? 'getsPaid' : 'pays')
    : t(role === 'candidate' ? 'won' : role === 'winner' ? 'winner' : 'discarded')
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
