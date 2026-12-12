/**
 * Format a number with an explicit sign: positive values get "+", zero and
 * negative values render as-is (so we never produce "+-5").
 */
export function formatSigned(value: number): string {
  if (value > 0) return `+${value}`
  return `${value}`
}

/** A player's color, lifted a little on the dark theme so it reads on dark surfaces. */
export function playerColor(color: string): string {
  return `color-mix(in srgb, ${color}, var(--color-stone-900) var(--player-lift))`
}

/** Tailwind text color for a score: green up, burnt orange down, grey for zero. */
export function scoreColor(value: number): string {
  if (value > 0) return 'text-up'
  if (value < 0) return 'text-down'
  return 'text-stone-400'
}
