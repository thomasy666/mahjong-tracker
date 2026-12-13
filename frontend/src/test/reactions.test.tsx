import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../api/client', () => ({
  rulesApi: { get: vi.fn(), sets: vi.fn(() => new Promise(() => {})) },
  playersApi: { list: vi.fn(() => Promise.resolve([])) },
  roundsApi: { list: vi.fn(() => Promise.resolve([])) },
}))

import type { Round } from '../api/client'
import { CountUp } from '../components/CountUp'
import { ReplayChart } from '../components/ReplayChart'
import { useNewLeader } from '../hooks/useNewLeader'
import { renderWithProviders } from './render'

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

describe('ReplayChart', () => {
  it('plays the night round by round, naming what happened', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const people = ['Ann', 'Ben'].map((name, i) => ({
      id: i + 1, name, color: '#000000', avatar_path: null, removed: false, score: 0,
    }))
    renderWithProviders(<ReplayChart rounds={[round(1, 3), round(2, -5)]} people={people} />)

    await user.click(screen.getByRole('button', { name: 'Replay the night' }))
    expect(screen.getByText('Round 0 of 2')).toBeInTheDocument()
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(screen.getByRole('status')).toHaveTextContent('Round 1: Ann takes the lead')
    await user.click(screen.getByRole('button', { name: 'Pause' }))
    act(() => { vi.advanceTimersByTime(30_000) })
    expect(screen.getByText('Round 1 of 2')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Skip to end' }))
    expect(screen.getByRole('status')).toHaveTextContent('Round 2: Ben takes the lead')
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
