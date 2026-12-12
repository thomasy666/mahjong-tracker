/**
 * Format a number with an explicit sign: positive values get "+", zero and
 * negative values render as-is (so we never produce "+-5").
 */
export function formatSigned(value: number): string {
  if (value > 0) return `+${value}`
  return `${value}`
}

/** Tailwind text color for a score: green up, burnt orange down, grey for zero. */
export function scoreColor(value: number): string {
  if (value > 0) return 'text-up'
  if (value < 0) return 'text-down'
  return 'text-stone-400'
}
