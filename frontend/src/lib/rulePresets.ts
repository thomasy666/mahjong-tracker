import type { HandRule, HouseRules } from '../api/client'
import { isBuiltIn } from './rules'

const hand = (id: string, points: number, options: Partial<HandRule> = {}): HandRule =>
  ({ id, name: '', points, repeats: false, doubles: false, never_doubled: false, ...options })

/** Complete sets of house rules to start from. Names are translated by id. */
export const RULE_PRESETS: { id: 'standard' | 'sichuan' | 'simple'; rules: HouseRules }[] = [
  {
    // Same as the server's defaults.
    id: 'standard',
    rules: {
      base: 1, self_drawn: 1, max_points: null, pay_rule: 'discarder',
      hands: [
        hand('triplets', 1),
        hand('flush', 3),
        hand('sevenPairs', 3),
        hand('kong', 1, { repeats: true }),
        hand('kongWin', 0, { doubles: true }),
        hand('flower', 1, { repeats: true, never_doubled: true }),
        hand('singleWait', 1),
      ],
    },
  },
  {
    // Sichuan "bloody battle": every feature doubles, up to four times.
    id: 'sichuan',
    rules: {
      base: 1, self_drawn: 0, max_points: 16, pay_rule: 'discarder',
      hands: [
        hand('triplets', 1, { doubles: true }),
        hand('flush', 2, { doubles: true }),
        hand('sevenPairs', 2, { doubles: true }),
        hand('kong', 1, { doubles: true, repeats: true }),
        hand('kongWin', 1, { doubles: true }),
      ],
    },
  },
  {
    id: 'simple',
    rules: { base: 1, self_drawn: 0, max_points: null, pay_rule: 'discarder', hands: [] },
  },
]

const values = (r: HouseRules) => JSON.stringify([
  r.base, r.self_drawn, r.max_points, r.pay_rule,
  r.hands.map((h) => [h.id, h.doubles ? Math.max(h.points, 1) : h.points, h.repeats, h.doubles, h.never_doubled]),
])

/** Whether two sets of rules score the same, whatever their hands are called. */
export const sameRules = (a: HouseRules, b: HouseRules) => values(a) === values(b)

const names = (r: HouseRules) =>
  JSON.stringify(r.hands.map((h) => [isBuiltIn(h) ? '' : h.name, h.translations?.en, h.translations?.zh]))

export const sameNames = (a: HouseRules, b: HouseRules) => names(a) === names(b)
