import type { RoundEvent } from './round'

/**
 * The round being played, per session context, so a reload or a tablet going
 * to sleep between two wins loses nothing.
 */
const KEY = 'mahjong_round_v1'

export type Drafts = Record<string, RoundEvent[]>

const isEvent = (e: unknown): e is RoundEvent => {
  const v = e as RoundEvent | null
  return (v?.kind === 'win' || v?.kind === 'payment')
    && Number.isInteger(v.player) && (v.source === 'all' || Number.isInteger(v.source))
    && Number.isInteger(v.points) && Array.isArray(v.hands)
}

export function readDrafts(): Drafts {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (typeof stored !== 'object' || stored === null) return {}
    return Object.fromEntries(
      Object.entries(stored).filter((e): e is [string, RoundEvent[]] => Array.isArray(e[1]) && e[1].every(isEvent)),
    )
  } catch {
    return {}
  }
}

export function writeDrafts(drafts: Drafts) {
  localStorage.setItem(KEY, JSON.stringify(drafts))
}
