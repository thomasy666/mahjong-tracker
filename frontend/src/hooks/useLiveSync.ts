import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { sessionsApi } from '../api/client'
import { invalidateGameData } from '../lib/queries'

const POLL_MS = 5000

/**
 * Keeps every device at the table in sync.
 *
 * Server-Sent Events push changes as they happen. If the stream is
 * unavailable or drops, the active session (id + revision) is polled as a
 * fallback; when it changes, all game data is refetched. Polling pauses while
 * the tab is hidden.
 */
export function useLiveSync() {
  const queryClient = useQueryClient()
  const [fallback, setFallback] = useState(() => typeof EventSource === 'undefined')

  const { data } = useQuery({
    queryKey: ['activeSession'],
    queryFn: sessionsApi.active,
    refetchInterval: fallback ? POLL_MS : false,
  })

  const signature = data === undefined ? undefined : `${data?.id ?? 'default'}:${data?.revision ?? ''}`
  const previous = useRef(signature)

  useEffect(() => {
    if (signature === undefined) return
    if (fallback && previous.current !== undefined && previous.current !== signature) {
      invalidateGameData(queryClient)
    }
    previous.current = signature
  }, [signature, fallback, queryClient])

  useEffect(() => {
    if (typeof EventSource === 'undefined') return
    const source = new EventSource('/api/events')
    let opened = false

    const onMessage = (event: MessageEvent<string>) => {
      if (event.data === 'game') invalidateGameData(queryClient)
      else if (event.data === 'draft') queryClient.invalidateQueries({ queryKey: ['draft'] })
      else if (event.data === 'rules') queryClient.invalidateQueries({ queryKey: ['rules'] })
    }
    const onOpen = () => {
      if (opened) {
        invalidateGameData(queryClient)
        queryClient.invalidateQueries({ queryKey: ['rules'] })
      }
      opened = true
      setFallback(false)
    }
    const onError = () => setFallback(true)

    source.addEventListener('message', onMessage)
    source.addEventListener('open', onOpen)
    source.addEventListener('error', onError)
    return () => {
      source.removeEventListener('message', onMessage)
      source.removeEventListener('open', onOpen)
      source.removeEventListener('error', onError)
      source.close()
    }
  }, [queryClient])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return
      invalidateGameData(queryClient)
      queryClient.invalidateQueries({ queryKey: ['rules'] })
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => document.removeEventListener('visibilitychange', onVisibility)
  }, [queryClient])
}
