import type { Round } from '../api/client'
import type { RoundEvent } from './round'

export interface PlayerHands {
  wins: number
  selfDrawn: number
  /** Times this player discarded someone else's winning tile. */
  dealtIn: number
  /** Average points per win, before multiplying by how many players paid. */
  average: number
  biggest: number
  /** Wins that included each kind of hand, by id; PLAIN for wins with nothing special. */
  kinds: Record<string, number>
}

export const PLAIN = 'plain'

/** How everyone wins, from the rounds that recorded it. */
export function handStats(rounds: Round[]) {
  const players = new Map<number, PlayerHands>()
  const kinds = new Map<string, { id: string; name: string; total: number }>()
  let biggest: { round: number; event: RoundEvent } | null = null

  const of = (id: number) => {
    let stats = players.get(id)
    if (!stats) {
      stats = { wins: 0, selfDrawn: 0, dealtIn: 0, average: 0, biggest: 0, kinds: {} }
      players.set(id, stats)
    }
    return stats
  }

  for (const round of rounds) {
    const wins = (round.events ?? []).filter((e) => e.kind === 'win')
    wins.forEach((event) => {
      const stats = of(event.player)
      stats.average = (stats.average * stats.wins + event.points) / (stats.wins + 1)
      stats.wins += 1
      stats.biggest = Math.max(stats.biggest, event.points)
      if (event.source === 'all') stats.selfDrawn += 1
      else of(event.source).dealtIn += 1
      for (const { id, name } of event.hands.length ? event.hands : [{ id: PLAIN, name: '' }]) {
        stats.kinds[id] = (stats.kinds[id] ?? 0) + 1
        const kind = kinds.get(id) ?? { id, name, total: 0 }
        kinds.set(id, { ...kind, total: kind.total + 1 })
      }
      if (!biggest || event.points > biggest.event.points) biggest = { round: round.number, event }
    })
  }
  return {
    players,
    /** Most common first. */
    kinds: [...kinds.values()].sort((a, b) => b.total - a.total),
    biggest: biggest as { round: number; event: RoundEvent } | null,
  }
}
