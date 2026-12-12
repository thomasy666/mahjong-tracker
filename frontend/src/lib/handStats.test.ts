import { describe, expect, it } from 'vitest'
import type { Round } from '../api/client'
import { handStats, PLAIN } from './handStats'
import type { RoundEvent, Source } from './round'

const win = (player: number, source: Source, points: number, ...hands: string[]): RoundEvent =>
  ({ kind: 'win', player, source, points, hands: hands.map((id) => ({ id, name: '', count: 2 })) })
const round = (number: number, events: RoundEvent[] | null): Round =>
  ({ id: number, number, recorder_id: null, recorder_ip: null, created_at: '', scores: [], events })

describe('handStats', () => {
  it('summarises how each player wins', () => {
    const { players, kinds, biggest } = handStats([
      round(3, [win(1, 'all', 6, 'flush', 'flower'), win(2, 3, 1), { ...win(3, 'all', 9), kind: 'payment' }]),
      round(2, null),
      round(1, [win(1, 2, 3, 'flower')]),
    ])
    expect(players.get(1)).toEqual({
      wins: 2, selfDrawn: 1, dealtIn: 0, average: 4.5, biggest: 6, kinds: { flush: 1, flower: 2 },
    })
    expect(players.get(2)).toMatchObject({ wins: 1, dealtIn: 1, kinds: { [PLAIN]: 1 } })
    expect(players.get(3)).toMatchObject({ wins: 0, dealtIn: 1 })
    expect(kinds[0]).toMatchObject({ id: 'flower', total: 2 })
    expect(biggest).toMatchObject({ round: 3, event: { player: 1, points: 6 } })
  })

  it('has nothing to show for rounds typed by hand', () => {
    expect(handStats([round(1, null)]).players.size).toBe(0)
  })
})
