/**
 * Who pays when someone wins off another player's discard:
 * - discarder: only the player who discarded pays
 * - shared: everyone pays, the discarder pays double
 * On a self-drawn win every other player always pays the same amount.
 */
export type PayRule = 'discarder' | 'shared'

/** 'self' for a self-drawn win, otherwise the id of the player who discarded. */
export type WinSource = 'self' | number

export function winDeltas(
  playerIds: number[],
  winner: number,
  source: WinSource,
  points: number,
  rule: PayRule,
): Map<number, number> {
  const deltas = new Map<number, number>()
  let pot = 0
  for (const id of playerIds) {
    if (id === winner) continue
    let pays = points
    if (source !== 'self') {
      if (rule === 'discarder') pays = id === source ? points : 0
      else pays = id === source ? points * 2 : points
    }
    deltas.set(id, pays === 0 ? 0 : -pays)
    pot += pays
  }
  deltas.set(winner, pot)
  return deltas
}
