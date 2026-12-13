import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pause, Play, SkipForward, X } from 'lucide-react'
import { btn } from '../lib/buttons'
import { useHandName } from '../lib/rules'
import { roundMoments, type StoryRound } from '../lib/story'
import { Card } from './Card'
import { ScoreChart } from './ScoreChart'
import type { StatPerson } from './Statistics'

const REPLAY_MS = 20_000
const MIN_STEP_MS = 300

/** The night's chart, which can draw itself again round by round. */
export function ReplayChart({ rounds, people }: { rounds: StoryRound[]; people: StatPerson[] }) {
  const { t } = useTranslation()
  const handName = useHandName()
  // How many rounds are drawn; null when not replaying.
  const [step, setStep] = useState<number | null>(null)
  const [paused, setPaused] = useState(false)
  const count = rounds.length
  const [seen, setSeen] = useState(count)
  // A round recorded or removed meanwhile ends the replay.
  if (count !== seen) {
    setSeen(count)
    setStep(null)
  }
  const moments = useMemo(() => roundMoments(rounds), [rounds])
  const playing = step !== null && step < count

  useEffect(() => {
    if (step === null || step >= count || paused) return
    const timer = setTimeout(() => setStep(step + 1), Math.max(REPLAY_MS / count, MIN_STEP_MS))
    return () => clearTimeout(timer)
  }, [step, count, paused])

  const start = () => {
    setStep(0)
    setPaused(false)
  }
  const moment = step === null ? undefined : moments.filter((m) => m.index < step).at(-1)
  const name = people.find((p) => p.id === moment?.player)?.name ?? ''
  const caption = !moment ? '' : moment.kind === 'lead'
    ? t('momentLead', { round: moment.round, name })
    : t('momentHand', {
        round: moment.round,
        name,
        points: t('pointCount', { count: moment.event.points }),
        hands: moment.event.hands.map((h) => handName(h)).join(t('listSeparator')) || t('hand.plain'),
      })

  return (
    <Card title={t('chartTitle')}>
      <ScoreChart className="h-72" upTo={step ?? undefined} />
      <div className="flex flex-wrap items-center gap-2 mt-2">
        {step === null ? (
          <button type="button" onClick={start} disabled={count < 2} className={btn.secondary}>
            <Play size={16} strokeWidth={1.5} aria-hidden="true" />{t('replay')}
          </button>
        ) : (
          <>
            {playing ? (
              <>
                <button type="button" aria-pressed={paused} onClick={() => setPaused(!paused)} className={btn.secondary}>
                  {paused ? <Play size={16} strokeWidth={1.5} aria-hidden="true" /> : <Pause size={16} strokeWidth={1.5} aria-hidden="true" />}
                  {t('pause')}
                </button>
                <button type="button" onClick={() => setStep(count)} className={btn.ghost}>
                  <SkipForward size={16} strokeWidth={1.5} aria-hidden="true" />{t('skipToEnd')}
                </button>
              </>
            ) : (
              <button type="button" onClick={start} className={btn.secondary}>
                <Play size={16} strokeWidth={1.5} aria-hidden="true" />{t('replayAgain')}
              </button>
            )}
            <button type="button" onClick={() => setStep(null)} className={btn.ghost}>
              <X size={16} strokeWidth={1.5} aria-hidden="true" />{t('close')}
            </button>
            <span className="ml-auto text-xs text-stone-500 tabular-nums">{t('roundOf', { number: step, count })}</span>
          </>
        )}
      </div>
      {step !== null && <p role="status" className="min-h-10 mt-2 text-sm text-stone-800">{caption}</p>}
    </Card>
  )
}
