import { useEffect, useState } from 'react'
import type { RoundEvent } from '../lib/round'
import { BIG_HAND } from '../lib/story'

const BANNER_MS = 2400

/** A big hand just added to the shared draft, for a moment. */
export function useBigHand(events: RoundEvent[] | undefined, contextKey: string) {
  const [seen, setSeen] = useState({ events, contextKey })
  const [banner, setBanner] = useState<{ key: number; event: RoundEvent } | null>(null)

  if (contextKey !== seen.contextKey) {
    setSeen({ events, contextKey })
    setBanner(null)
  } else if (events !== seen.events) {
    const previous = seen.events
    const added = previous !== undefined && events !== undefined
      && events.length === previous.length + 1
      && events[events.length - 1]
    const event = added ? events[events.length - 1] : null
    if (event && event.kind === 'win' && event.points >= BIG_HAND) {
      setBanner({ key: (banner?.key ?? 0) + 1, event })
    }
    setSeen({ events, contextKey })
  }

  useEffect(() => {
    if (!banner) return
    const timer = setTimeout(() => setBanner(null), BANNER_MS)
    return () => clearTimeout(timer)
  }, [banner])

  return banner
}
