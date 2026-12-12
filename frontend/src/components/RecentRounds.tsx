import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi } from '../api/client'
import { formatSigned, scoreColor } from '../lib/format'
import { btn } from '../lib/buttons'
import { ScoreChart } from './ScoreChart'
import { Segmented } from './Segmented'

const SHOWN = 50

/**
 * The last few rounds as a score sheet, in the same columns as the board above,
 * so each player's results line up under their total.
 */
export function RecentRounds({ onShowAll }: { onShowAll: () => void }) {
  const { t } = useTranslation()
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const { data: rounds } = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const [view, setView] = useState<'sheet' | 'chart'>('sheet')
  if (!players?.length || !rounds?.length) return null

  return (
    <section className="hidden md:flex md:flex-col md:flex-1 md:min-h-0 bg-white rounded-xl border border-stone-900/[0.08] overflow-hidden">
      <div className="flex items-center justify-between h-11 shrink-0 px-4 border-b border-stone-900/[0.08]">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-stone-900">{t('recentRounds')}</h2>
          <Segmented
            label={t('recentRounds')}
            value={view}
            onChange={setView}
            options={[{ value: 'sheet', label: t('sheetView') }, { value: 'chart', label: t('chartView') }]}
          />
        </div>
        <button type="button" onClick={onShowAll} className={`${btn.ghost} -mr-2`}>
          {t('allRounds')}
        </button>
      </div>
      {view === 'chart' ? (
        <ScoreChart className="flex-1 p-4" />
      ) : (
      <ol
        className="grid content-start grid-cols-[repeat(var(--cols),minmax(0,1fr))] text-sm tabular-nums flex-1 min-h-0 overflow-y-auto"
        // Column rules run to the bottom, like a score sheet waiting to be filled.
        style={{
          '--cols': players.length,
          backgroundImage: 'linear-gradient(to right, color-mix(in srgb, var(--color-stone-900) 8%, transparent) 1px, transparent 1px)',
          backgroundSize: `calc(100% / ${players.length}) 100%`,
          backgroundAttachment: 'local',
        } as React.CSSProperties}
      >
        {rounds.slice(0, SHOWN).map((round) => {
          const deltas = new Map(round.scores.map((s) => [s.player_id, s.delta]))
          return (
            <li key={round.id} className="contents">
              {players.map((p, i) => {
                const delta = deltas.get(p.id)
                return (
                  <span key={p.id} className="flex items-center justify-between h-9 xl:h-10 px-4 border-b border-stone-900/[0.05] xl:text-base">
                    <span className="text-xs text-stone-400">{i === 0 ? round.number : ''}</span>
                    <span className={delta === undefined ? 'text-stone-300' : scoreColor(delta)}>
                      {delta === undefined ? '–' : formatSigned(delta)}
                    </span>
                  </span>
                )
              })}
            </li>
          )
        })}
      </ol>
      )}
    </section>
  )
}
