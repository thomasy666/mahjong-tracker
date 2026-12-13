import { useCallback, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { playersApi, roundsApi } from '../api/client'
import { formatSigned, playerColor } from '../lib/format'

interface Series {
  id: number
  name: string
  color: string
  removed: boolean
  /** Running total after each round; index 0 is the start (0). */
  totals: number[]
}

const PAD = { top: 20, bottom: 24, left: 40 }
const LABEL_GAP = 16
const MAX_NAME = 10

const shorten = (name: string) => (name.length > MAX_NAME ? `${name.slice(0, MAX_NAME - 1)}…` : name)
/** Roughly how wide a label is at 12px; Chinese characters take a full square. */
const textWidth = (text: string) => [...text].reduce((w, c) => w + (c > '\u2e80' ? 12 : 7), 0)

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
 * Running totals across the session, one line per player, named where the line
 * ends. Pointing at a round adds everyone's total at that point.
 */
export function ScoreChart({ className = '', upTo }: {
  className?: string
  /** Draw only this many rounds, on axes that still fit them all. */
  upTo?: number
}) {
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
  const top = Math.max(...all, 0)
  const bottom = Math.min(...all, 0)
  const range = top - bottom || 1
  const step = niceStep(range, 4)
  // The lines use the full height; only round numbers inside the range get a grid line.
  const ticks: number[] = []
  for (let v = Math.ceil(bottom / step) * step; v <= top; v += step) ticks.push(v)

  const names = series.map((s) => shorten(s.name))
  const right = 20 + Math.max(...names.map(textWidth)) + 34
  const innerW = Math.max(width - PAD.left - right, 1)
  const innerH = Math.max(height - PAD.top - PAD.bottom, 1)
  const x = (i: number) => PAD.left + (i / count) * innerW
  const y = (v: number) => PAD.top + ((top - v) / range) * innerH
  const every = Math.ceil(count / Math.max(Math.floor(innerW / 28), 1))
  const xLabels = Array.from({ length: count + 1 }, (_, i) => i).filter((i) => i % every === 0)

  const end = Math.min(upTo ?? count, count)
  const replaying = upTo !== undefined

  // Names sit next to the line ends, pushed apart where lines end close together.
  const labels = series
    .map((s, i) => ({ s, name: names[i], at: y(s.totals[end] ?? 0) }))
    .sort((a, b) => a.at - b.at)
  labels.forEach((l, i) => { if (i) l.at = Math.max(l.at, labels[i - 1].at + LABEL_GAP) })
  for (let i = labels.length - 1; i >= 0; i--) {
    labels[i].at = Math.min(labels[i].at, i === labels.length - 1 ? PAD.top + innerH : labels[i + 1].at - LABEL_GAP)
  }

  const pointed = replaying ? null : hover
  const shown = Math.min(pointed ?? end, count)
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const i = Math.round(((e.clientX - rect.left - PAD.left) / innerW) * count)
    setHover(Math.min(Math.max(i, 0), count))
  }
  const colorOf = (s: Series) => (s.removed ? 'var(--color-stone-400)' : playerColor(s.color))

  return (
    <div ref={boxRef} className={`relative min-h-0 ${className}`}>
      {width > 0 && (
        <svg
          width={width}
          height={height}
          className="absolute inset-0 touch-pan-y tabular-nums"
          role="img"
          aria-label={`${t('scoreChart')}: ${series.map((s) => `${s.name} ${formatSigned(s.totals[end] ?? 0)}`).join(', ')}`}
          fontSize="11"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={PAD.left} x2={x(count)} y1={y(v)} y2={y(v)}
                stroke="var(--color-stone-900)"
                strokeOpacity={v === 0 ? 0.25 : 0.07}
              />
              <text x={PAD.left - 8} y={y(v)} textAnchor="end" dominantBaseline="middle" fill="var(--color-stone-500)">
                {formatSigned(v)}
              </text>
            </g>
          ))}
          {pointed === null && xLabels.map((i) => (
            <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fill="var(--color-stone-500)">{i}</text>
          ))}

          {pointed !== null && (
            <>
              <line x1={x(shown)} x2={x(shown)} y1={PAD.top} y2={PAD.top + innerH} stroke="var(--color-stone-900)" strokeOpacity="0.2" />
              <text
                x={Math.min(Math.max(x(shown), PAD.left + 16), x(count) - 8)} y={height - 6}
                textAnchor="middle" fontWeight="500" fill="var(--color-stone-900)"
              >
                {shown === 0 ? t('start') : t('roundN', { number: shown })}
              </text>
            </>
          )}

          {series.map((s) => (
            <polyline
              key={s.id}
              points={s.totals.slice(0, end + 1).map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              fill="none"
              stroke={colorOf(s)}
              strokeWidth={s.removed ? 1.5 : 2}
              strokeDasharray={s.removed ? '4 3' : undefined}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {pointed !== null && series.map((s) => (
            <circle
              key={s.id}
              cx={x(shown)} cy={y(s.totals[shown] ?? 0)} r="4"
              fill={colorOf(s)} stroke="var(--color-white)" strokeWidth="2"
            />
          ))}

          {labels.map(({ s, name, at }) => (
            <g key={s.id} transform={`translate(${x(end) + 12} ${at})`} fontSize="12">
              <circle r="3" fill={colorOf(s)} />
              <text x="8" dominantBaseline="middle" fontWeight="500" fill={s.removed ? 'var(--color-stone-400)' : 'var(--color-stone-800)'}>
                {name}
                {(pointed !== null || replaying) && <tspan dx="5" fontWeight="400" fill="var(--color-stone-600)">{formatSigned(s.totals[shown] ?? 0)}</tspan>}
              </text>
            </g>
          ))}
        </svg>
      )}
    </div>
  )
}
