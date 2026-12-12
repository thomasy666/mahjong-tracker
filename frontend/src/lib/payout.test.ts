import { describe, expect, it } from 'vitest'
import { winDeltas } from './payout'

const ids = [1, 2, 3, 4]
const at = (m: Map<number, number>) => ids.map((id) => m.get(id))

describe('winDeltas', () => {
  it('charges everyone the same on a self-drawn win, whatever the rule', () => {
    expect(at(winDeltas(ids, 2, 'self', 8, 'discarder'))).toEqual([-8, 24, -8, -8])
    expect(at(winDeltas(ids, 2, 'self', 8, 'shared'))).toEqual([-8, 24, -8, -8])
  })

  it('charges only the discarder under the discarder rule', () => {
    expect(at(winDeltas(ids, 1, 3, 8, 'discarder'))).toEqual([8, 0, -8, 0])
  })

  it('charges everyone, the discarder double, under the shared rule', () => {
    expect(at(winDeltas(ids, 1, 3, 8, 'shared'))).toEqual([32, -8, -16, -8])
  })

  it('works with three players and always sums to zero', () => {
    const d = winDeltas([1, 2, 3], 1, 2, 5, 'shared')
    expect([...d.values()].reduce((a, b) => a + b, 0)).toBe(0)
  })
})
