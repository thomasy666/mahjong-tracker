import { useEffect } from 'react'

interface WakeLockSentinelLike {
  release(): Promise<void>
}

export const wakeLockSupported = () =>
  typeof navigator !== 'undefined' && 'wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function'

/** Holds a screen wake lock while `enabled` is true, re-acquiring it when the tab becomes visible again. */
export function useWakeLock(enabled: boolean) {
  useEffect(() => {
    if (!enabled || !wakeLockSupported()) return
    let active = true
    let sentinel: WakeLockSentinelLike | null = null

    const acquire = async () => {
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (!active) {
          void lock.release().catch(() => {})
          return
        }
        if (sentinel && sentinel !== lock) void sentinel.release().catch(() => {})
        sentinel = lock
      } catch {
        // Request refused (e.g. low battery or background tab); nothing to do.
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire()
    }

    void acquire()
    document.addEventListener('visibilitychange', onVisibilityChange)

    return () => {
      active = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      if (sentinel) {
        void sentinel.release().catch(() => {})
        sentinel = null
      }
    }
  }, [enabled])
}
