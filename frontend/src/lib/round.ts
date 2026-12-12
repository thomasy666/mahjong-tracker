import type { HandRule, HouseRules } from '../api/client'

/** 'all' for a self-drawn win (everyone still playing pays), otherwise who discarded. */
export type Source = 'all' | number

/** How often each kind of hand applied, by rule id. */
export type HandCounts = Record<string, number>

/**
 * One thing that happened in a round. The round goes on after a win: the
 * winner is out and no longer pays, until one player is left or tiles run out.
 * Points are fixed when recorded, so later rule changes don't alter them.
 */
export interface RoundEvent {
  kind: 'win' | 'payment'
  player: number
  source: Source
  /** Points per paying player. */
  points: number
  hands: { id: string; name: string; count: number }[]
}

/** How much a doubling hand multiplies the win by. */
export const multiplier = (hand: HandRule, count = 1) => 2 ** (Math.max(hand.points, 1) * count)

export function handPoints(rules: HouseRules, counts: HandCounts, selfDrawn: boolean): number {
  let doubled = rules.base + (selfDrawn ? rules.self_drawn : 0)
  let flat = 0
  let factor = 1
  for (const hand of rules.hands) {
    const count = counts[hand.id] ?? 0
    if (hand.doubles) factor *= multiplier(hand, count)
    else if (hand.never_doubled) flat += hand.points * count
    else doubled += hand.points * count
  }
  const total = doubled * factor + flat
  return rules.max_points === null ? total : Math.min(total, rules.max_points)
}

/** Play the round's events in order: what each player gains, and who is out. */
export function playRound(playerIds: number[], events: RoundEvent[], payRule: HouseRules['pay_rule']) {
  const deltas = new Map(playerIds.map((id) => [id, 0]))
  const out: number[] = []
  for (const { kind, player, source, points } of events) {
    for (const id of playerIds) {
      if (id === player) continue
      let pays = 0
      if (id === source) pays = kind === 'win' && payRule === 'shared' ? points * 2 : points
      else if (!out.includes(id) && (source === 'all' || (kind === 'win' && payRule === 'shared'))) pays = points
      deltas.set(id, (deltas.get(id) ?? 0) - pays)
      deltas.set(player, (deltas.get(player) ?? 0) + pays)
    }
    if (kind === 'win') out.push(player)
  }
  return { deltas, out }
}
