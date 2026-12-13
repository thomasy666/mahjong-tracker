import { describe, expect, it } from 'vitest'
import { headToHead, highlights, records, roundMoments, type StoryRound } from './story'

const round = (number: number, deltas: number[], more: Partial<StoryRound> = {}): StoryRound => ({
  number, session_id: 1, events: null, paid: [],
  scores: deltas.map((delta, i) => ({ player_id: i + 1, delta })), ...more,
})

describe('records', () => {
  it('finds the longest streak and best comeback within one session', () => {
    const rounds = [
      round(1, [-8, 8]), round(2, [3, -3]), round(3, [9, -9]), round(4, [-1, 1]),
      round(1, [2, -2], { session_id: 2 }), round(2, [2, -2], { session_id: 2 }),
    ]
    const { streak, comeback, win, hand } = records(rounds)
    expect(streak).toMatchObject({ player: 1, length: 2, from: rounds[1], to: rounds[2] })
    expect(comeback).toMatchObject({ player: 1, low: -8, high: 4, from: rounds[0], to: rounds[2] })
    expect(win).toMatchObject({ player: 1, points: 9 })
    expect(hand).toBeNull()
  })
})

describe('headToHead', () => {
  it('nets out what two people paid each other', () => {
    const { net, known } = headToHead([
      round(1, [5, -5], { paid: [{ payer: 2, receiver: 1, points: 5 }] }),
      round(2, [-2, 2], { paid: [{ payer: 1, receiver: 2, points: 2 }] }),
      round(3, [1, -1]),
    ])
    expect([net(1, 2), net(2, 1), net(1, 3), known]).toEqual([3, -3, null, 2])
  })
})

describe('highlights', () => {
  it('tells who leads since when, who is on a streak and the biggest win', () => {
    const rounds = [round(1, [4, -4, 0]), round(2, [-1, 6, -5]), round(3, [-1, 3, -2])]
    expect(highlights(rounds, [1, 2, 3])).toEqual([
      // Two points each after round 2 would be a tie; here 2 is ahead of 3 to 2.
      { key: 'tookLead', player: 2, count: 0, round: 3 },
      { key: 'onStreak', player: 2, count: 2 },
      { key: 'biggestRoundBy', player: 2, count: 6, round: 2 },
    ])
    expect(highlights([round(1, [0, 0, 0])], [1, 2, 3])).toEqual([])
  })
})

describe('roundMoments', () => {
  it('notices a new sole leader and big hands, and not a tie that breaks the same way', () => {
    const big = { kind: 'win' as const, player: 2, source: 1, points: 6, hands: [] }
    const moments = roundMoments([
      round(1, [2, -2]),
      round(2, [-2, 2]), // level again
      round(3, [1, -1]), // the same leader as before the tie
      round(4, [-6, 6], { events: [big, { ...big, points: 4 }] }),
    ])
    expect(moments).toMatchObject([
      { kind: 'lead', player: 1, round: 1 },
      { kind: 'bigHand', player: 2, round: 4, event: { points: 6 } },
      { kind: 'lead', player: 2, round: 4 },
    ])
  })
})
