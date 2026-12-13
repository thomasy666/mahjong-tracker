import type { RoundEvent } from './round'

/** A round of one session or of any; ids are players or people, the caller decides. */
export interface StoryRound {
  number: number
  session_id?: number | null
  session_name?: string | null
  scores: { player_id: number; delta: number }[]
  events: RoundEvent[] | null
  /** Who paid whom; empty when the scores alone don't tell. */
  paid: { payer: number; receiver: number; points: number }[]
}

export interface Streak { player: number; length: number; from: StoryRound; to: StoryRound }
export interface Comeback { player: number; low: number; high: number; from: StoryRound; to: StoryRound }

/** The best of the rounds given, oldest first. Streaks and comebacks stay within one session. */
export function records(rounds: StoryRound[]) {
  let hand: { round: StoryRound; event: RoundEvent } | null = null
  let win: { round: StoryRound; player: number; points: number } | null = null
  let streak: Streak | null = null
  let comeback: Comeback | null = null
  const runs = new Map<string, { total: number; low: number; lowAt: StoryRound; wins: number; since: StoryRound }>()

  for (const round of rounds) {
    for (const event of round.events ?? []) {
      if (event.kind === 'win' && (!hand || event.points > hand.event.points)) hand = { round, event }
    }
    for (const { player_id: player, delta } of round.scores) {
      if (delta > 0 && (!win || delta > win.points)) win = { round, player, points: delta }

      const key = `${round.session_id}:${player}`
      const run = runs.get(key) ?? { total: 0, low: 0, lowAt: round, wins: 0, since: round }
      runs.set(key, run)
      run.total += delta
      if (run.total <= run.low) Object.assign(run, { low: run.total, lowAt: round })
      // Only a comeback when it starts below zero and ends above it.
      if (run.low < 0 && run.total > 0 && (!comeback || run.total - run.low > comeback.high - comeback.low)) {
        comeback = { player, low: run.low, high: run.total, from: run.lowAt, to: round }
      }
      if (delta <= 0) run.wins = 0
      else {
        if (!run.wins) run.since = round
        run.wins += 1
        if (run.wins > 1 && (!streak || run.wins > streak.length)) {
          streak = { player, length: run.wins, from: run.since, to: round }
        }
      }
    }
  }
  // Assigned inside the loops, which the type checker does not follow.
  return { hand, win, streak, comeback } as {
    hand: { round: StoryRound; event: RoundEvent } | null
    win: { round: StoryRound; player: number; points: number } | null
    streak: Streak | null
    comeback: Comeback | null
  }
}

/** Net points between every two people: `net(a, b)` is positive when a is ahead of b. */
export function headToHead(rounds: StoryRound[]) {
  const totals = new Map<string, number>()
  const add = (a: number, b: number, points: number) => totals.set(`${a}:${b}`, (totals.get(`${a}:${b}`) ?? 0) + points)
  let known = 0
  for (const round of rounds) {
    if (round.paid.length || round.scores.every((s) => !s.delta)) known += 1
    for (const { payer, receiver, points } of round.paid) {
      add(receiver, payer, points)
      add(payer, receiver, -points)
    }
  }
  return {
    /** Null when the two never paid each other. */
    net: (a: number, b: number) => totals.get(`${a}:${b}`) ?? null,
    /** Rounds that tell who paid whom. */
    known,
  }
}

export interface Highlight {
  key: 'ledFromStart' | 'tookLead' | 'onStreak' | 'biggestHandBy' | 'biggestRoundBy' | 'climbing' | 'drySpell'
  player: number
  count: number
  round?: number
}

const MAX_HIGHLIGHTS = 3

/** What is worth mentioning about the night so far, most interesting first. */
export function highlights(rounds: StoryRound[], players: number[]): Highlight[] {
  const found: Highlight[] = []
  const totals = new Map(players.map((id) => [id, 0]))
  const lows = new Map(players.map((id) => [id, { total: 0, round: 0 }]))
  const wins = new Map(players.map((id) => [id, 0]))
  const dry = new Map(players.map((id) => [id, 0]))
  let leader: number | null = null
  let leadSince = 0

  rounds.forEach((round, i) => {
    const deltas = new Map(round.scores.map((s) => [s.player_id, s.delta]))
    for (const id of players) {
      const delta = deltas.get(id) ?? 0
      const total = totals.get(id)! + delta
      totals.set(id, total)
      if (total <= lows.get(id)!.total) lows.set(id, { total, round: round.number })
      wins.set(id, delta > 0 ? wins.get(id)! + 1 : 0)
      dry.set(id, delta > 0 ? 0 : dry.get(id)! + 1)
    }
    const top = Math.max(...totals.values())
    const first = players.filter((id) => totals.get(id) === top)
    const now = first.length === 1 ? first[0] : null
    if (now !== leader) {
      leader = now
      leadSince = i
    }
  })

  const most = (counts: Map<number, number>, atLeast: number) =>
    [...counts].filter(([, n]) => n >= atLeast).sort((a, b) => b[1] - a[1])[0]

  if (leader !== null) {
    found.push(leadSince === 0
      ? { key: 'ledFromStart', player: leader, count: 0 }
      : { key: 'tookLead', player: leader, count: 0, round: rounds[leadSince].number })
  }
  const streak = most(wins, 2)
  if (streak) found.push({ key: 'onStreak', player: streak[0], count: streak[1] })

  const { hand, win } = records(rounds)
  if (hand) found.push({ key: 'biggestHandBy', player: hand.event.player, count: hand.event.points, round: hand.round.number })
  else if (win) found.push({ key: 'biggestRoundBy', player: win.player, count: win.points, round: win.round.number })

  const spread = Math.max(...totals.values()) - Math.min(...totals.values())
  const climbs = new Map(players.filter((id) => lows.get(id)!.total < 0).map((id) => [id, totals.get(id)! - lows.get(id)!.total]))
  const climb = most(climbs, Math.max(spread / 4, 1))
  if (climb) found.push({ key: 'climbing', player: climb[0], count: climb[1], round: lows.get(climb[0])!.round })

  const spell = most(dry, 4)
  if (spell) found.push({ key: 'drySpell', player: spell[0], count: spell[1] })

  // Something about different people first, then more about the same ones.
  const others = found.filter((h, i) => found.findIndex((o) => o.player === h.player) === i)
  const chosen = [...others, ...found.filter((h) => !others.includes(h))].slice(0, MAX_HIGHLIGHTS)
  return found.filter((h) => chosen.includes(h))
}

/** A win worth at least this much gets noticed. */
export const BIG_HAND = 5

export type Moment =
  | { kind: 'lead'; index: number; round: number; player: number }
  | { kind: 'bigHand'; index: number; round: number; player: number; event: RoundEvent }

/** New leaders and big hands, round by round. Rounds are oldest first. */
export function roundMoments(rounds: StoryRound[]): Moment[] {
  const found: Moment[] = []
  const totals = new Map<number, number>()
  // The last one to be ahead alone, so a tie that breaks the same way is not news.
  let leader: number | null = null
  rounds.forEach((round, index) => {
    const at = { index, round: round.number }
    for (const event of round.events ?? []) {
      if (event.kind === 'win' && event.points >= BIG_HAND) {
        found.push({ kind: 'bigHand', ...at, player: event.player, event })
      }
    }
    for (const { player_id, delta } of round.scores) totals.set(player_id, (totals.get(player_id) ?? 0) + delta)
    const top = Math.max(...totals.values())
    const first = [...totals].filter(([, total]) => total === top)
    if (first.length === 1 && top > 0 && first[0][0] !== leader) {
      leader = first[0][0]
      found.push({ kind: 'lead', ...at, player: leader })
    }
  })
  return found
}
