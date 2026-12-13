import type { HouseRules } from '../api/client'
import { isBuiltIn } from './rules'

const values = (r: HouseRules) => JSON.stringify([
  r.base, r.self_drawn, r.max_points, r.pay_rule,
  r.hands.map((h) => [h.id, h.doubles ? Math.max(h.points, 1) : h.points, h.repeats, h.doubles, h.never_doubled]),
])

/** Whether two sets of rules score the same, whatever their hands are called. */
export const sameRules = (a: HouseRules, b: HouseRules) => values(a) === values(b)

const names = (r: HouseRules) =>
  JSON.stringify(r.hands.map((h) => [isBuiltIn(h) ? '' : h.name, h.translations?.en, h.translations?.zh]))

export const sameNames = (a: HouseRules, b: HouseRules) => names(a) === names(b)
