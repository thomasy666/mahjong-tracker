import type { HouseRules } from '../api/client'

/** A small, fixed set of rules, independent of the defaults. */
export const testRules: HouseRules = {
  base: 1,
  self_drawn: 0,
  max_points: null,
  pay_rule: 'discarder',
  hands: [
    { id: 'triplets', name: '', points: 1, repeats: false, doubles: false, never_doubled: false },
    { id: 'flush', name: '', points: 3, repeats: false, doubles: false, never_doubled: false },
    { id: 'sevenPairs', name: '', points: 3, repeats: false, doubles: false, never_doubled: false },
    { id: 'kong', name: '', points: 1, repeats: true, doubles: false, never_doubled: false },
    { id: 'kongWin', name: '', points: 0, repeats: false, doubles: true, never_doubled: false },
    { id: 'flower', name: '', points: 1, repeats: true, doubles: false, never_doubled: true },
  ],
}
