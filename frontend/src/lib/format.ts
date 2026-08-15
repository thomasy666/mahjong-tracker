/**
 * Format a number with an explicit sign: positive values get "+", zero and
 * negative values render as-is (so we never produce "+-5").
 */
export function formatSigned(value: number): string {
  if (value > 0) return `+${value}`
  return `${value}`
}
