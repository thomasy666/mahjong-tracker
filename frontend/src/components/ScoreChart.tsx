import { useCallback, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi } from '../api/client'
import { formatSigned, playerColor, scoreColor } from '../lib/format'

interface Series {
  id: number
  name: string
  color: string
  removed: boolean
  /** Running total after each round; index 0 is the start (0). */
  totals: number[]
}

const PAD = { top: 12, right: 12, bottom: 24, left: 40 }

/** A step that gives about `count` round-numbered ticks across the range. */
function niceStep(range: number, count: number) {
  const raw = range / count
  const mag = 10 ** Math.floor(Math.log10(raw || 1))
  const norm = raw / mag
  return (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag
}

/** Tracks an element's size. A callback ref, so it also works when the element appears later. */
function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, size] as const
}

/**
 * Running totals across the session, one line per player. Hovering a round
 * shows everyone's total at that point in the legend.
 */
export function ScoreChart({ className = '' }: { className?: string }) {
  const { t } = useTranslation()
  const { data: players } = useQuery({ queryKey: ['players'], queryFn: playersApi.list })
  const { data: rounds } = useQuery({ queryKey: ['rounds'], queryFn: roundsApi.list })
  const [boxRef, { width, height }] = useSize()
  const [hover, setHover] = useState<number | null>(null)

  const series = useMemo<Series[]>(() => {
    if (!players || !rounds) return []
    const ordered = [...rounds].reverse()
    const list: Series[] = players.map((p) => ({ id: p.id, name: p.name, color: p.color, removed: false, totals: [0] }))
    const byId = new Map(list.map((s) => [s.id, s]))
    for (const round of ordered) {
      for (const s of round.scores) {
        if (!byId.has(s.player_id)) {
          const removed: Series = { id: s.player_id, name: s.player_name, color: '', removed: true, totals: [] }
          list.push(removed)
          byId.set(s.player_id, removed)
        }
      }
    }
    ordered.forEach((round, i) => {
      const deltas = new Map(round.scores.map((s) => [s.player_id, s.delta]))
      for (const s of list) {
        const prev = s.totals[i] ?? 0
        s.totals[i + 1] = prev + (deltas.get(s.id) ?? 0)
      }
    })
    for (const s of list) s.totals[0] = 0
    return list
  }, [players, rounds])

  const count = rounds?.length ?? 0
  if (!count || !series.length) {
    return <p className={`py-8 text-center text-sm text-stone-500 ${className}`}>{t('noRounds')}</p>
  }

  const all = series.flatMap((s) => s.totals)
  const step = niceStep(Math.max(...all, 0) - Math.min(...all, 0) || 10, 4)
  const yMin = Math.floor(Math.min(...all, 0) / step) * step
  const yMax = Math.ceil(Math.max(...all, 0) / step) * step || step
  const ticks: number[] = []
  for (let v = yMin; v <= yMax + step / 2; v += step) ticks.push(v)

  const innerW = Math.max(width - PAD.left - PAD.right, 1)
  const innerH = Math.max(height - PAD.top - PAD.bottom, 1)
  const x = (i: number) => PAD.left + (i / count) * innerW
  const y = (v: number) => PAD.top + ((yMax - v) / (yMax - yMin)) * innerH
  const xLabels = count <= 12 ? Array.from({ length: count + 1 }, (_, i) => i) : [0, Math.round(count / 2), count]

  const shown = hover ?? count
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - rect.left - PAD.left) / innerW) * count)
    setHover(Math.min(Math.max(i, 0), count))
  }

  return (
    <div className={`flex flex-col min-h-0 ${className}`}>
      {/* Legend doubles as the readout for the hovered round. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm tabular-nums">
        <span className="basis-full text-xs text-stone-500">
          {hover === null ? t('total') : hover === 0 ? t('start') : t('roundN', { number: hover })}
        </span>
        {series.map((s) => (
          <span key={s.id} className={`inline-flex items-center gap-1.5 ${s.removed ? 'text-stone-400' : 'text-stone-700'}`}>
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: s.removed ? 'var(--color-stone-400)' : playerColor(s.color) }}
              aria-hidden="true"
            />
            {s.name}
            <span className={`font-medium ${s.removed ? '' : scoreColor(s.totals[shown] ?? 0)}`}>
              {formatSigned(s.totals[shown] ?? 0)}
            </span>
          </span>
        ))}
      </div>

      <div ref={boxRef} className="relative flex-1 min-h-[160px] mt-2">
        {width > 0 && (
          <svg
            width={width}
            height={height}
            className="absolute inset-0 touch-none"
            role="img"
            aria-label={t('scoreChart')}
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          >
            {ticks.map((v) => (
              <g key={v}>
                <line
                  x1={PAD.left} x2={width - PAD.right} y1={y(v)} y2={y(v)}
                  stroke="var(--color-stone-900)"
                  strokeOpacity={v === 0 ? 0.25 : 0.07}
                />
                <text x={PAD.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle" fontSize="11" fill="var(--color-stone-500)" className="tabular-nums">
                  {formatSigned(v)}
                </text>
              </g>
            ))}
            {xLabels.map((i) => (
              <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--color-stone-500)" className="tabular-nums">
                {i}
              </text>
            ))}

            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--color-stone-900)" strokeOpacity="0.2" />
            )}

            {series.map((s) => {
              const points = s.totals.map((v, i) => `${x(i)},${y(v)}`).join(' ')
              return (
                <polyline
                  key={s.id}
                  points={points}
                  fill="none"
                  stroke={s.removed ? 'var(--color-stone-400)' : playerColor(s.color)}
                  strokeWidth={s.removed ? 1.5 : 2}
                  strokeDasharray={s.removed ? '4 3' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )
            })}

            {series.map((s) => (
              <circle
                key={s.id}
                cx={x(shown)} cy={y(s.totals[shown] ?? 0)} r={hover === null ? 3 : 4}
                fill={s.removed ? 'var(--color-stone-400)' : playerColor(s.color)}
                stroke="var(--color-white)" strokeWidth="2"
              />
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}
