import { useState, useRef, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Dices } from 'lucide-react'
import { Modal } from './Modal'
import { btn } from '../lib/buttons'

const FACE_TARGETS: Record<number, { x: number; y: number }> = {
  1: { x: 0, y: 0 },
  2: { x: 0, y: -90 },
  3: { x: 0, y: -180 },
  4: { x: 0, y: 90 },
  5: { x: -90, y: 0 },
  6: { x: 90, y: 0 },
}

const CUBE = 52
const HALF = CUBE / 2

function Pip({ row, col, red, big }: { row: number; col: number; red?: boolean; big?: boolean }) {
  return (
    <div
      className={`rounded-full ${red ? 'bg-[#b91c1c]' : 'bg-[#292524]'}`}
      style={{
        gridRow: row,
        gridColumn: col,
        width: big ? 15 : 8,
        height: big ? 15 : 8,
        alignSelf: 'center',
        justifySelf: 'center',
        boxShadow: 'inset 0 1px 1px rgba(0,0,0,0.35)',
      }}
    />
  )
}

// Pip positions on a 3×3 grid; 1 and 4 are red, as on Chinese dice.
const LAYOUTS: Record<number, [number, number][]> = {
  1: [[2, 2]],
  2: [[1, 3], [3, 1]],
  3: [[1, 3], [2, 2], [3, 1]],
  4: [[1, 1], [1, 3], [3, 1], [3, 3]],
  5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]],
  6: [[1, 1], [1, 3], [2, 1], [2, 3], [3, 1], [3, 3]],
}

function DieFace({ value }: { value: number }) {
  return (
    <div
      className="absolute inset-0 rounded-[10px] bg-tile border border-tile-edge grid grid-cols-3 grid-rows-3 p-1.5 shadow-[inset_0_-3px_0_rgba(0,0,0,0.06)]"
      style={{ backfaceVisibility: 'hidden' }}
    >
      {LAYOUTS[value].map(([row, col], i) => (
        <Pip key={i} row={row} col={col} red={value === 1 || value === 4} big={value === 1} />
      ))}
    </div>
  )
}

function Cube({ rotX, rotY }: { rotX: number; rotY: number }) {
  const transforms = [
    `rotateY(0deg) translateZ(${HALF}px)`,
    `rotateY(90deg) translateZ(${HALF}px)`,
    `rotateY(180deg) translateZ(${HALF}px)`,
    `rotateY(-90deg) translateZ(${HALF}px)`,
    `rotateX(90deg) translateZ(${HALF}px)`,
    `rotateX(-90deg) translateZ(${HALF}px)`,
  ]
  return (
    <div style={{ width: CUBE, height: CUBE, perspective: 600, filter: 'drop-shadow(0 6px 6px rgba(0,0,0,0.3))' }}>
      <div
        className="w-full h-full relative"
        style={{
          transformStyle: 'preserve-3d',
          transform: `translateZ(-${HALF}px) rotateX(${rotX}deg) rotateY(${rotY}deg)`,
          transition: 'transform 1.5s var(--ease-out)',
        }}
      >
        {[1, 2, 3, 4, 5, 6].map((f, i) => (
          <div key={f} className="absolute inset-0" style={{ transform: transforms[i] }}>
            <DieFace value={f} />
          </div>
        ))}
      </div>
    </div>
  )
}

const SIZE = 280
const C = SIZE / 2
const STACKS = 17
const WALL_START = 52
const PITCH = (SIZE - WALL_START * 2) / STACKS
const TILE_W = PITCH - 1.5
const TILE_H = 13
const WALL_Y = SIZE - WALL_START + 2

/**
 * The table seen from above: green felt with the four walls of 17 stacks.
 * Wall 0 is in front of you, then right, across and left. The active wall
 * lights up and the counted stacks (from the right end, as seen by that
 * wall's player) are marked where the wall breaks.
 */
function TableTop({ activeWall, breakPoint, directions }: { activeWall: number | null; breakPoint: number; directions: string[] }) {
  const labels = [
    { x: C, y: SIZE - 14, rotate: 0 },
    { x: SIZE - 14, y: C, rotate: -90 },
    { x: C, y: 22, rotate: 0 },
    { x: 14, y: C, rotate: 90 },
  ]
  return (
    <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="absolute inset-0 w-full h-full" aria-hidden="true">
      <defs>
        <radialGradient id="felt" cx="50%" cy="45%" r="70%">
          <stop offset="0%" stopColor="var(--color-felt)" />
          <stop offset="100%" stopColor="var(--color-felt-deep)" />
        </radialGradient>
      </defs>
      <rect width={SIZE} height={SIZE} rx="16" fill="url(#felt)" />
      <rect x="6" y="6" width={SIZE - 12} height={SIZE - 12} rx="11" fill="none" stroke="rgba(255,255,255,0.06)" />

      {[0, 1, 2, 3].map((wall) => {
        const active = activeWall === wall
        // Counting from the right end of this wall, as its player sees it.
        const breakIndex = STACKS - breakPoint
        return (
          <g key={wall} transform={`rotate(${-90 * wall} ${C} ${C})`} opacity={activeWall === null || active ? 1 : 0.5}>
            {Array.from({ length: STACKS }, (_, i) => {
              const x = WALL_START + i * PITCH + 0.75
              const counted = active && i >= breakIndex
              return (
                <g key={i}>
                  <rect x={x} y={WALL_Y} width={TILE_W} height={TILE_H} rx="1.5" fill="var(--color-tile)" />
                  <rect x={x} y={WALL_Y + TILE_H - 3} width={TILE_W} height="3" rx="1" fill={counted ? '#c2410c' : 'var(--color-tile-edge)'} />
                </g>
              )
            })}
            {active && (
              <line
                x1={WALL_START + breakIndex * PITCH} x2={WALL_START + breakIndex * PITCH}
                y1={WALL_Y - 7} y2={WALL_Y + TILE_H + 4}
                stroke="var(--color-tile)" strokeWidth="2" strokeLinecap="round"
              />
            )}
          </g>
        )
      })}

      {labels.map((l, i) => (
        <text
          key={i}
          x={l.x} y={l.y}
          transform={l.rotate ? `rotate(${l.rotate} ${l.x} ${l.y})` : undefined}
          textAnchor="middle" dominantBaseline="middle"
          fontSize="11" fontWeight={activeWall === i ? 600 : 400}
          fill={activeWall === i ? 'var(--color-tile)' : 'rgba(247,242,230,0.55)'}
        >
          {directions[i]}
        </text>
      ))}
    </svg>
  )
}

/** The roll button; the felt table opens large in a dialog and is gone once play starts. */
export function DiceButton() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className={`${btn.secondary} !h-8 !px-3`}>
        <Dices size={16} strokeWidth={1.5} aria-hidden="true" />
        {t('roll')}
      </button>
      {open && <DiceDialog onClose={() => setOpen(false)} />}
    </>
  )
}

function DiceDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const [dice, setDice] = useState([1, 1])
  const [rot1, setRot1] = useState({ x: 0, y: 0 })
  const [rot2, setRot2] = useState({ x: 0, y: 0 })
  const [rolling, setRolling] = useState(false)
  const [activeWall, setActiveWall] = useState<number | null>(null)
  const [breakPoint, setBreakPoint] = useState(1)
  const state1 = useRef({ x: 0, y: 0 })
  const state2 = useRef({ x: 0, y: 0 })
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined)

  const directions = [t('dirSelf'), t('dirRight'), t('dirAcross'), t('dirLeft')]

  const getNextRot = (current: number, target: number) => {
    const minSpin = 720
    const diff = current + minSpin - target
    const k = Math.ceil(diff / 360)
    return target + k * 360
  }

  const roll = () => {
    setRolling(true)
    setActiveWall(null)

    const v1 = Math.floor(Math.random() * 6) + 1
    const v2 = Math.floor(Math.random() * 6) + 1

    const t1 = FACE_TARGETS[v1]
    const extra1 = Math.floor(Math.random() * 2) * 360
    const nextX1 = getNextRot(state1.current.x, t1.x) + extra1
    const nextY1 = getNextRot(state1.current.y, t1.y) + extra1
    state1.current = { x: nextX1, y: nextY1 }
    setRot1({ x: nextX1, y: nextY1 })

    const t2 = FACE_TARGETS[v2]
    const extra2 = Math.floor(Math.random() * 2) * 360
    const nextX2 = getNextRot(state2.current.x, t2.x) + extra2
    const nextY2 = getNextRot(state2.current.y, t2.y) + extra2
    state2.current = { x: nextX2, y: nextY2 }
    setRot2({ x: nextX2, y: nextY2 })

    settle.current = setTimeout(() => {
      const sum = v1 + v2
      const bp = Math.min(v1, v2)
      setDice([v1, v2])
      setActiveWall((sum - 1) % 4)
      setBreakPoint(bp)
      setRolling(false)
    }, 1500)
  }

  // Opening the dialog is the roll; a short delay lets the dice render first.
  useEffect(() => {
    const start = setTimeout(roll, 80)
    return () => {
      clearTimeout(start)
      clearTimeout(settle.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const sum = dice[0] + dice[1]
  const settled = activeWall !== null && !rolling

  return (
    <Modal title={t('diceRoller')} onClose={onClose}>
      <div className="relative mx-auto w-full aspect-square">
        <TableTop activeWall={rolling ? null : activeWall} breakPoint={breakPoint} directions={directions} />
        <div className="absolute inset-0 flex items-center justify-center gap-4">
          <Cube rotX={rot1.x} rotY={rot1.y} />
          <Cube rotX={rot2.x} rotY={rot2.y} />
        </div>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-3 tabular-nums" aria-live="polite">
        <span className="text-sm text-stone-500">
          {t('sum')} <span className="ml-1 text-[28px] leading-none font-medium text-stone-900">{settled ? sum : '–'}</span>
        </span>
        <span className={`text-sm text-right ${settled ? 'text-stone-700' : 'invisible'}`}>
          {t('breakFrom')} <span className="font-medium text-stone-900">{directions[activeWall ?? 0]}</span> · {breakPoint}
        </span>
      </div>
      <div className="flex gap-2 mt-4">
        <button type="button" onClick={roll} disabled={rolling} className={`${btn.secondary} flex-1`}>{t('rollAgain')}</button>
        <button type="button" onClick={onClose} className={`${btn.primary} flex-1`}>{t('done')}</button>
      </div>
    </Modal>
  )
}
