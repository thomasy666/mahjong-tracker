import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook } from '@testing-library/react'

import type { Round } from '../api/client'
import { CountUp } from '../components/CountUp'
import { useNewLeader } from '../hooks/useNewLeader'

const round = (id: number, first: number): Round => ({
  id, number: id, recorder_id: null, recorder_ip: null, created_at: '', events: null, paid: [],
  scores: [first, -first].map((delta, i) => ({ player_id: i + 1, player_name: '', delta })),
})

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => vi.useRealTimers())

describe('CountUp', () => {
  it('counts to a new total, showing the difference on the way', () => {
    const { container, rerender } = render(<CountUp value={2} animate />)
    rerender(<CountUp value={12} animate />)
    expect(container).toHaveTextContent('+2+10')
    act(() => { vi.advanceTimersByTime(1000) })
    expect(container).toHaveTextContent(/^\+12$/)
  })
})

describe('useNewLeader', () => {
  it('speaks up for a round just added, not for what was already there or an undo', () => {
    const one = [round(1, 3)]
    const two = [round(2, -5), ...one]
    const { result, rerender } = renderHook(({ rounds }) => useNewLeader(rounds), { initialProps: { rounds: one } })
    expect(result.current).toBeNull()
    rerender({ rounds: two })
    expect(result.current).toBe(2)
    act(() => { vi.advanceTimersByTime(3000) })
    expect(result.current).toBeNull()
    rerender({ rounds: one })
    expect(result.current).toBeNull()
    // Another session's rounds.
    rerender({ rounds: [round(9, -5), round(8, 1), round(7, 1)] })
    expect(result.current).toBeNull()
  })
})
