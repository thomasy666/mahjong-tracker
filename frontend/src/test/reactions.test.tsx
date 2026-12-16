import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('../api/client', () => ({
  sessionsApi: {
    active: vi.fn(() => Promise.resolve({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 0, revision: 'a' })),
  },
}))

import type { Round } from '../api/client'
import type { RoundEvent } from '../lib/round'
import { CountUp } from '../components/CountUp'
import { useBigHand } from '../hooks/useBigHand'
import { useLiveSync } from '../hooks/useLiveSync'
import { useNewLeader } from '../hooks/useNewLeader'

const round = (id: number, first: number): Round => ({
  id, number: id, recorder_id: null, recorder_ip: null, created_at: '', events: null, paid: [],
  scores: [first, -first].map((delta, i) => ({ player_id: i + 1, player_name: '', delta })),
})

const win = (points: number, player = 1): RoundEvent => ({
  kind: 'win', player, source: 'all', points, hands: [],
})

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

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

describe('useBigHand', () => {
  type Props = { events: RoundEvent[] | undefined; contextKey: string }

  it('fires when a big win is appended to an already-loaded draft', () => {
    const big = win(5)
    const { result, rerender } = renderHook(
      ({ events, contextKey }: Props) => useBigHand(events, contextKey),
      { initialProps: { events: [] as RoundEvent[], contextKey: 'session:1' } },
    )
    expect(result.current).toBeNull()
    rerender({ events: [big], contextKey: 'session:1' })
    expect(result.current?.event).toEqual(big)
  })

  it('does not fire on initial load', () => {
    const loaded = renderHook(() => useBigHand([win(8)], 'session:1'))
    expect(loaded.result.current).toBeNull()

    const { result, rerender } = renderHook(
      ({ events, contextKey }: Props) => useBigHand(events, contextKey),
      { initialProps: { events: undefined as RoundEvent[] | undefined, contextKey: 'session:1' } },
    )
    rerender({ events: [win(8)], contextKey: 'session:1' })
    expect(result.current).toBeNull()
  })

  it('does not fire on small wins, payments, or removals', () => {
    const small = win(4)
    const payment: RoundEvent = { kind: 'payment', player: 2, source: 4, points: 9, hands: [] }
    const { result, rerender } = renderHook(
      ({ events, contextKey }: Props) => useBigHand(events, contextKey),
      { initialProps: { events: [] as RoundEvent[], contextKey: 'session:1' } },
    )
    rerender({ events: [small], contextKey: 'session:1' })
    expect(result.current).toBeNull()
    rerender({ events: [small, payment], contextKey: 'session:1' })
    expect(result.current).toBeNull()
    rerender({ events: [small], contextKey: 'session:1' })
    expect(result.current).toBeNull()
  })

  it('resets on a contextKey change', () => {
    const big = win(8)
    const { result, rerender } = renderHook(
      ({ events, contextKey }: Props) => useBigHand(events, contextKey),
      { initialProps: { events: [] as RoundEvent[], contextKey: 'session:1' } },
    )
    rerender({ events: [big], contextKey: 'session:1' })
    expect(result.current).not.toBeNull()
    rerender({ events: [big], contextKey: 'session:2' })
    expect(result.current).toBeNull()
  })

  it('clears after 2400ms', () => {
    const { result, rerender } = renderHook(
      ({ events, contextKey }: Props) => useBigHand(events, contextKey),
      { initialProps: { events: [] as RoundEvent[], contextKey: 'session:1' } },
    )
    rerender({ events: [win(8)], contextKey: 'session:1' })
    expect(result.current).not.toBeNull()
    act(() => { vi.advanceTimersByTime(2000) })
    expect(result.current).not.toBeNull()
    act(() => { vi.advanceTimersByTime(400) })
    expect(result.current).toBeNull()
  })
})

class MockEventSource {
  static instances: MockEventSource[] = []
  private listeners = new Map<string, Set<(event: Event) => void>>()
  closed = false
  url: string

  constructor(url: string) {
    this.url = url
    MockEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: (event: Event) => void) {
    const listeners = this.listeners.get(type) ?? new Set()
    listeners.add(listener)
    this.listeners.set(type, listeners)
  }

  removeEventListener(type: string, listener: (event: Event) => void) {
    this.listeners.get(type)?.delete(listener)
  }

  close() {
    this.closed = true
  }

  emit(type: string, data = '') {
    const event = type === 'message' ? new MessageEvent('message', { data }) : new Event(type)
    for (const listener of this.listeners.get(type) ?? []) listener(event)
  }
}

describe('useLiveSync', () => {
  function setup() {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    renderHook(() => useLiveSync(), { wrapper })
    const source = MockEventSource.instances.at(-1)!
    return { queryClient, invalidate, source }
  }

  beforeEach(() => {
    MockEventSource.instances = []
    vi.stubGlobal('EventSource', MockEventSource)
  })

  it('invalidates the draft query on a draft event', () => {
    const { invalidate, source } = setup()
    act(() => source.emit('message', 'draft'))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['draft'] })
  })

  it('invalidates game queries on a game event', () => {
    const { invalidate, source } = setup()
    act(() => source.emit('message', 'game'))
    for (const key of ['players', 'people', 'standings', 'rounds', 'statistics', 'allTime', 'sessions', 'activeSession', 'draft']) {
      expect(invalidate).toHaveBeenCalledWith({ queryKey: [key] })
    }
  })

  it('invalidates rules on a rules event', () => {
    const { invalidate, source } = setup()
    act(() => source.emit('message', 'rules'))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['rules'] })
  })

  it('resyncs when the connection reopens', () => {
    const { invalidate, source } = setup()
    act(() => source.emit('open'))
    expect(invalidate).not.toHaveBeenCalled()
    act(() => source.emit('open'))
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['players'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['rules'] })
  })
})
