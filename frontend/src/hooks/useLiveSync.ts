import { useEffect, useRef } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { sessionsApi } from '../api/client'
import { invalidateGameData } from '../lib/queries'

const POLL_MS = 5000

/**
 * Keeps every device at the table in sync with one cheap poll.
 *
 * Only the active session (id + revision) is polled; when it changes —
 * someone recorded, undid or corrected a round, or switched sessions on another device —
 * all game data is refetched. Polling pauses while the tab is hidden.
 */
export function useLiveSync() {
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: ['activeSession'],
    queryFn: sessionsApi.active,
    refetchInterval: POLL_MS,
  })

  const signature = data === undefined ? undefined : `${data?.id ?? 'default'}:${data?.revision ?? ''}`
  const previous = useRef(signature)

  useEffect(() => {
    if (signature === undefined) return
    if (previous.current !== undefined && previous.current !== signature) {
      invalidateGameData(queryClient)
    }
    previous.current = signature
  }, [signature, queryClient])
}
