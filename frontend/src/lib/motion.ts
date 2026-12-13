import { usePref } from './prefs'

/** Whether to animate: switched on for this device, and the system does not ask for less motion. */
export function useReactions() {
  const [pref] = usePref('reactions')
  return pref === 'on' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false
}
