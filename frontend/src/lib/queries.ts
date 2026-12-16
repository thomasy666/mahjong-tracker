import type { QueryClient } from '@tanstack/react-query'

/**
 * Every query whose data depends on the active session's players/rounds.
 * Mutations call this instead of hand-listing keys, so no view goes stale.
 */
const GAME_KEYS = ['players', 'people', 'standings', 'rounds', 'statistics', 'allTime', 'sessions', 'activeSession', 'draft'] as const

export function invalidateGameData(queryClient: QueryClient) {
  for (const key of GAME_KEYS) {
    queryClient.invalidateQueries({ queryKey: [key] })
  }
}
