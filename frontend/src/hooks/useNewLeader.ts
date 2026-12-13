import { useEffect, useState } from 'react'
import type { Round } from '../api/client'
import { roundMoments } from '../lib/story'

const SHOWN_MS = 2400

/** Who just took the lead, for a moment after the round that did it. Rounds are newest first. */
export function useNewLeader(rounds: Round[] | undefined) {
  const [seen, setSeen] = useState(rounds)
  const [leader, setLeader] = useState<{ player: number; round: number } | null>(null)

  if (rounds !== seen) {
    setSeen(rounds)
    // Only a round added to the list already on screen counts: not undo, edits or another session.
    const added = seen && rounds && rounds.length > seen.length &&
      (seen.length ? rounds.some((r) => r.id === seen[0].id) : rounds.length === 1)
    const lead = added
      ? roundMoments([...rounds].reverse()).find((m) => m.kind === 'lead' && m.index === rounds.length - 1)
      : undefined
    setLeader(lead ? { player: lead.player, round: rounds![0].id } : null)
  }

  useEffect(() => {
    if (!leader) return
    const timer = setTimeout(() => setLeader(null), SHOWN_MS)
    return () => clearTimeout(timer)
  }, [leader])

  return leader?.player ?? null
}
