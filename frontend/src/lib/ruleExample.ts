import type { HandRule, HouseRules } from '../api/client'
import { handPoints, type HandCounts } from './round'

/**
 * Wins that show what the rules come to. While a hand is being edited the
 * example uses that hand, otherwise the biggest one.
 */
export function ruleExamples(rules: HouseRules, editing: HandRule | undefined) {
  const adds = rules.hands.filter((h) => !h.doubles && h.points > 0)
  const biggest = [...adds].filter((h) => !h.repeats).sort((a, b) => b.points - a.points)[0]
  const extra = adds.find((h) => h.repeats && h.never_doubled) ?? adds.find((h) => h.repeats)
  const multiplies = editing?.doubles ? editing : rules.hands.find((h) => h.doubles)
  const main = editing && !editing.doubles ? editing : biggest

  const win = (...hands: (HandRule | undefined)[]) => {
    const used = [...new Set(hands.filter((h) => h !== undefined))]
    const counts: HandCounts = Object.fromEntries(used.map((h) => [h.id, 1]))
    return { hands: used, points: handPoints(rules, counts, false) }
  }
  const first = win(main, extra)
  const second = multiplies && win(main, extra, multiplies)
  return second ? [first, second] : [first]
}
