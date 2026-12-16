import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, renderHook, screen, waitFor } from '@testing-library/react'

vi.mock('../api/client', () => ({
  gameApi: {},
  adminApi: {},
  rulesApi: { sets: vi.fn(() => new Promise(() => {})) },
  aiApi: { status: vi.fn(() => new Promise(() => {})) },
}))

import { useWakeLock, wakeLockSupported } from '../hooks/useWakeLock'
import { useTheme } from '../lib/theme'
import { SettingsContent } from '../components/Settings'
import { renderWithProviders } from './render'

const originalWakeLock = Object.getOwnPropertyDescriptor(navigator, 'wakeLock')

function setWakeLock(request: (type: string) => Promise<unknown>) {
  Object.defineProperty(navigator, 'wakeLock', {
    configurable: true,
    value: { request },
  })
}

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: state,
  })
}

const stubMatchMedia = () => vi.stubGlobal('matchMedia', vi.fn(() => ({
  matches: false,
  addEventListener: vi.fn(),
  removeEventListener: vi.fn(),
})))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'wakeLock')
  if (originalWakeLock) Object.defineProperty(navigator, 'wakeLock', originalWakeLock)
  setVisibility('visible')
  document.querySelector('meta[name="theme-color"]')?.remove()
  localStorage.clear()
})

describe('wakeLockSupported', () => {
  it('is true only when navigator.wakeLock.request exists', () => {
    expect(wakeLockSupported()).toBe(false)
    setWakeLock(vi.fn(() => Promise.resolve({ release: vi.fn() })))
    expect(wakeLockSupported()).toBe(true)
  })
})

describe('useWakeLock', () => {
  it('requests a screen lock when enabled and releases it on unmount', async () => {
    const sentinel = { release: vi.fn(() => Promise.resolve()) }
    const request = vi.fn(() => Promise.resolve(sentinel))
    setWakeLock(request)

    const { unmount } = renderHook(() => useWakeLock(true))

    expect(request).toHaveBeenCalledWith('screen')
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1))
    unmount()
    expect(sentinel.release).toHaveBeenCalledTimes(1)
  })

  it('releases the lock when toggled off', async () => {
    const sentinel = { release: vi.fn(() => Promise.resolve()) }
    const request = vi.fn(() => Promise.resolve(sentinel))
    setWakeLock(request)

    const { rerender } = renderHook(({ enabled }) => useWakeLock(enabled), {
      initialProps: { enabled: true },
    })
    await waitFor(() => expect(request).toHaveBeenCalled())

    rerender({ enabled: false })
    expect(sentinel.release).toHaveBeenCalledTimes(1)
  })

  it('releases a lock that resolves after unmount', async () => {
    let resolveRequest!: (sentinel: { release: ReturnType<typeof vi.fn> }) => void
    const sentinel = { release: vi.fn(() => Promise.resolve()) }
    const request = vi.fn(() => new Promise((resolve) => { resolveRequest = resolve }))
    setWakeLock(request)

    const { unmount } = renderHook(() => useWakeLock(true))
    unmount()

    resolveRequest(sentinel)
    await waitFor(() => expect(sentinel.release).toHaveBeenCalledTimes(1))
  })

  it('re-requests the lock when the page becomes visible again', async () => {
    const first = { release: vi.fn(() => Promise.resolve()) }
    const second = { release: vi.fn(() => Promise.resolve()) }
    const request = vi.fn()
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(second)
    setWakeLock(request)

    const { unmount } = renderHook(() => useWakeLock(true))
    await waitFor(() => expect(request).toHaveBeenCalledTimes(1))

    setVisibility('hidden')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(request).toHaveBeenCalledTimes(1)

    setVisibility('visible')
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    await waitFor(() => expect(request).toHaveBeenCalledTimes(2))

    unmount()
    expect(second.release).toHaveBeenCalledTimes(1)
  })

  it('does nothing when disabled', async () => {
    const request = vi.fn(() => Promise.resolve({ release: vi.fn() }))
    setWakeLock(request)

    renderHook(() => useWakeLock(false))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(request).not.toHaveBeenCalled()
  })

  it('does nothing when unsupported', async () => {
    const { unmount } = renderHook(() => useWakeLock(true))
    act(() => { document.dispatchEvent(new Event('visibilitychange')) })
    expect(() => unmount()).not.toThrow()
  })

  it('ignores rejected requests', async () => {
    const request = vi.fn(() => Promise.reject(new Error('not allowed')))
    setWakeLock(request)

    const { unmount } = renderHook(() => useWakeLock(true))
    await waitFor(() => expect(request).toHaveBeenCalled())
    expect(() => unmount()).not.toThrow()
  })
})

describe('theme-color meta', () => {
  it('follows the active theme', () => {
    const meta = document.createElement('meta')
    meta.name = 'theme-color'
    meta.content = '#f5f5f4'
    document.head.appendChild(meta)

    stubMatchMedia()

    localStorage.setItem('theme', 'dark')
    const { result, rerender } = renderHook(() => useTheme())
    expect(result.current[0]).toBe('dark')
    expect(meta.content).toBe('#141312')

    act(() => result.current[1]('light'))
    rerender()
    expect(meta.content).toBe('#f5f5f4')
  })
})

describe('Settings keep screen awake', () => {
  it('shows the toggle when wake lock is supported', async () => {
    stubMatchMedia()
    setWakeLock(vi.fn(() => Promise.resolve({ release: vi.fn(() => Promise.resolve()) })))
    renderWithProviders(<SettingsContent onClose={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: 'App' }))
    expect(screen.getByText('Keep screen awake')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: 'Keep screen awake' })).toBeInTheDocument()
  })

  it('hides the toggle when wake lock is unsupported', async () => {
    stubMatchMedia()
    renderWithProviders(<SettingsContent onClose={() => {}} />)
    fireEvent.click(screen.getByRole('radio', { name: 'App' }))
    expect(screen.queryByText('Keep screen awake')).not.toBeInTheDocument()
  })
})
