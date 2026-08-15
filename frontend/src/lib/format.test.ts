import { describe, it, expect } from 'vitest'
import { formatSigned } from './format'

describe('formatSigned', () => {
  it('prefixes positive values with +', () => {
    expect(formatSigned(5)).toBe('+5')
  })

  it('renders zero without a sign', () => {
    expect(formatSigned(0)).toBe('0')
  })

  it('renders negative values with their own sign (never "+-5")', () => {
    expect(formatSigned(-5)).toBe('-5')
  })
})
