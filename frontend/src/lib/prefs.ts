import { useSyncExternalStore } from 'react'

/** Per-device preferences, shared live between components via localStorage. */
interface Prefs {
  entryMode: 'win' | 'manual'
  /** Animations when a win or a round is recorded. */
  reactions: 'on' | 'off'
  /** Keep the screen awake while the app is open. */
  keepAwake: 'off' | 'on'
}

const OPTIONS: { [K in keyof Prefs]: readonly Prefs[K][] } = {
  // The first option is the default.
  entryMode: ['win', 'manual'],
  reactions: ['on', 'off'],
  keepAwake: ['off', 'on'],
}

const listeners = new Set<() => void>()
const subscribe = (fn: () => void) => {
  listeners.add(fn)
  return () => { listeners.delete(fn) }
}

function read<K extends keyof Prefs>(key: K): Prefs[K] {
  const stored = localStorage.getItem(key)
  return OPTIONS[key].find((o) => o === stored) ?? OPTIONS[key][0]
}

export function usePref<K extends keyof Prefs>(key: K) {
  const value = useSyncExternalStore(subscribe, () => read(key))
  const set = (next: Prefs[K]) => {
    localStorage.setItem(key, next)
    listeners.forEach((fn) => fn())
  }
  return [value, set] as const
}
