import { describe, expect, it } from 'vitest'
import { handPoints, playRound, type RoundEvent, type Source } from './round'
import { testRules } from '../test/rules'

const ids = [1, 2, 3, 4]
const win = (player: number, source: Source, points: number): RoundEvent => ({ kind: 'win', player, source, points, hands: [] })
const pay = (player: number, source: Source, points: number): RoundEvent => ({ ...win(player, source, points), kind: 'payment' })
const play = (events: RoundEvent[], rule: 'discarder' | 'shared' = 'discarder') => {
  const { deltas, out } = playRound(ids, events, rule)
  return { deltas: ids.map((id) => deltas.get(id)), out }
}

describe('handPoints', () => {
  it('adds each part of the hand to the basic win', () => {
    expect(handPoints(testRules, {}, false)).toBe(1)
    expect(handPoints(testRules, { flush: 1, flower: 2, kong: 1 }, false)).toBe(7)
  })
  it('doubles a win after a four of a kind, but not its flowers', () => {
    expect(handPoints(testRules, { kongWin: 1 }, false)).toBe(2)
    expect(handPoints(testRules, { kongWin: 1, kong: 1, flush: 1, flower: 2 }, true)).toBe(12)
  })
  it('multiplies by four when a hand doubles twice', () => {
    const hands = testRules.hands.map((h) => (h.id === 'flush' ? { ...h, doubles: true, points: 2 } : h))
    expect(handPoints({ ...testRules, hands }, { flush: 1, kongWin: 1 }, false)).toBe(8)
  })
  it('applies the self-drawn bonus and the limit', () => {
    expect(handPoints({ ...testRules, self_drawn: 2 }, {}, true)).toBe(3)
    expect(handPoints({ ...testRules, max_points: 5 }, { flush: 1, flower: 4 }, true)).toBe(5)
  })
})

describe('playRound', () => {
  it('charges only the players still in for later wins', () => {
    expect(play([win(1, 'all', 2), win(2, 'all', 3), win(3, 4, 5)])).toEqual({ deltas: [6, 4, 0, -10], out: [1, 2, 3] })
  })
  it('lets two players win off the same discard', () => {
    expect(play([win(1, 4, 2), win(2, 4, 3)]).deltas).toEqual([2, 3, 0, -5])
  })
  it('charges everyone still in, the discarder double, under the shared rule', () => {
    expect(play([win(1, 2, 1), win(2, 3, 4)], 'shared').deltas).toEqual([4, 10, -9, -5])
  })
  it('pays extra payments without putting anyone out', () => {
    expect(play([pay(2, 'all', 1), win(1, 'all', 1), pay(3, 'all', 1), pay(1, 4, 2)], 'shared'))
      .toEqual({ deltas: [4, 1, 0, -5], out: [1] })
  })
})
