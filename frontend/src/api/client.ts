import axios from 'axios'
import type { HandCounts, RoundEvent, Source } from '../lib/round'

const api = axios.create({ baseURL: '/api' })

/** Header carrying the admin code for destructive endpoints (percent-encoded so any characters survive). */
const adminHeaders = (code?: string) =>
  code ? { headers: { 'X-Admin-Code': encodeURIComponent(code) } } : undefined

export interface Player {
  id: number
  /** The same for every session this person plays in. */
  person_id: number
  name: string
  color: string
  avatar_path: string | null
  score: number
}

export interface Standing extends Omit<Player, 'person_id'> {
  /** Removed players stay in standings while they have rounds in this session. */
  removed: boolean
}

export interface Paid {
  payer: number
  receiver: number
  points: number
}

export interface RoundScore {
  player_id: number
  player_name: string
  delta: number
}

export interface Round {
  id: number
  /** 1-based position within the session, oldest first. */
  number: number
  recorder_id: number | null
  recorder_ip: string | null
  created_at: string
  scores: RoundScore[]
  /** The wins behind the scores; null for rounds typed by hand. */
  events: RoundEvent[] | null
  /** Who paid whom; empty when the scores alone don't tell. */
  paid: Paid[]
}

/** Returned only to the device that recorded the round. */
export interface RecordedRound extends Round {
  undo_token: string
}

/** Someone who has played before, in any session. */
export interface Person {
  id: number
  name: string
  color: string
  avatar_path: string | null
  /** Rounds played across all sessions. */
  rounds: number
  /** In the current session. */
  playing: boolean
  deleted: boolean
}

export const peopleApi = {
  list: () => api.get<Person[]>('/people').then(r => r.data),
  update: (id: number, data: { name: string; color: string }) =>
    api.patch<Person>(`/people/${id}`, data).then(r => r.data),
  uploadAvatar: (id: number, file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return api.post<Person>(`/people/${id}/avatar`, formData).then(r => r.data)
  },
  removeAvatar: (id: number) => api.delete<Person>(`/people/${id}/avatar`).then(r => r.data),
  /** Anyone with rounds needs the admin code, and can be restored. */
  delete: (id: number, adminCode?: string) => api.delete(`/people/${id}`, adminHeaders(adminCode)),
  restore: (id: number) => api.post<Person>(`/people/${id}/restore`).then(r => r.data),
}

export const playersApi = {
  list: () => api.get<Player[]>('/players').then(r => r.data),
  create: (name: string, color: string) => api.post<Player>('/players', { name, color }).then(r => r.data),
  /** Add someone who played before to the current session. */
  join: (personId: number) => api.post<Player>('/players', { person_id: personId }).then(r => r.data),
  /** Players with history are hidden (not erased) and need the admin code. */
  delete: (id: number, adminCode?: string) => api.delete(`/players/${id}`, adminHeaders(adminCode)),
  isLocked: (id: number) => api.get<{ locked: boolean }>(`/players/${id}/locked`).then(r => r.data.locked),
}

export const roundsApi = {
  list: () => api.get<Round[]>('/rounds').then(r => r.data),
  create: (scores: { player_id: number; delta: number }[], recorder_id?: number, events?: RoundEvent[]) =>
    api.post<RecordedRound>('/rounds', { scores, recorder_id, events }).then(r => r.data),
  update: (id: number, scores: { player_id: number; delta: number }[], adminCode: string) =>
    api.put<Round>(`/rounds/${id}`, { scores }, adminHeaders(adminCode)).then(r => r.data),
  /** Take back a round this device just recorded; works briefly, without the admin code. */
  undo: (id: number, undoToken: string) =>
    api.delete(`/rounds/${id}`, { headers: { 'X-Undo-Token': undoToken } }),
  delete: (id: number, adminCode: string) => api.delete(`/rounds/${id}`, adminHeaders(adminCode)),
  draft: () => api.get<RoundEvent[]>('/rounds/draft').then(r => r.data),
  saveDraft: (events: RoundEvent[]) => api.put<RoundEvent[]>('/rounds/draft', { events }).then(r => r.data),
}

export const gameApi = {
  standings: () => api.get<Standing[]>('/game/standings').then(r => r.data),
  statistics: () => api.get<Statistic[]>('/game/statistics').then(r => r.data),
  allTime: () => api.get<AllTimeStatistics>('/game/all-time').then(r => r.data),
  reset: (adminCode: string) => api.post('/game/reset', null, adminHeaders(adminCode)),
}

export interface Statistic {
  id: number
  name: string
  removed: boolean
  color: string
  rounds: number
  win_rate: number
  avg: number
  best: number
  worst: number
}

/** Ids are person ids, the same in every session. */
export interface AllTimeStatistics {
  people: (Statistic & { sessions: number; total: number; avatar_path: string | null })[]
  /** Every round ever, oldest first. */
  rounds: {
    id: number
    number: number
    session_id: number | null
    session_name: string | null
    scores: { player_id: number; delta: number }[]
    events: RoundEvent[] | null
    paid: Paid[]
  }[]
}

export const adminApi = {
  verify: (code: string) => api.post('/admin/verify', { code }),
  changeCode: (old_code: string, new_code: string) => api.patch('/admin/code', { old_code, new_code }),
}

export type Language = 'en' | 'zh'

/** Something in a winning hand that adds points. */
export interface HandRule {
  id: string
  /** As it was first typed; built-in hands are translated by id instead. */
  name: string
  /** What an added hand is called in each language. */
  translations?: Partial<Record<Language, string>>
  points: number
  /** Can occur several times in one hand, e.g. flowers. */
  repeats: boolean
  /** Doubles the win instead of adding points; `points` is then how many times. */
  doubles: boolean
  /** Added after doubling, e.g. flowers. */
  never_doubled: boolean
}

export interface HouseRules {
  base: number
  self_drawn: number
  max_points: number | null
  /** Off a discard: only the discarder pays, or everyone still in with the discarder double. */
  pay_rule: 'discarder' | 'shared'
  hands: HandRule[]
}

/** A named set of house rules. */
export interface RuleSet {
  id: string
  /** Empty for the sets the app starts with, which are named by id. */
  name: string
  rules: HouseRules
}

export interface RuleLibrary {
  /** The set that scores new rounds. */
  active: string
  sets: RuleSet[]
  /** What each hand is called, in every set and in past rounds. */
  names: Record<string, HandRule['translations']>
}

export const rulesApi = {
  /** The rules in use. */
  get: () => api.get<HouseRules>('/rules').then(r => r.data),
  sets: () => api.get<RuleLibrary>('/rules/sets').then(r => r.data),
  /** Changes a set, or adds it if its id is new. */
  saveSet: ({ id, name, rules }: RuleSet) => api.put<RuleLibrary>(`/rules/sets/${id}`, { name, rules }).then(r => r.data),
  deleteSet: (id: string) => api.delete<RuleLibrary>(`/rules/sets/${id}`).then(r => r.data),
  use: (id: string) => api.put<RuleLibrary>('/rules/active', { id }).then(r => r.data),
}

/** What the AI understood of a spoken win; null where it was not said. */
export interface WinGuess {
  player: number
  source: Source | null
  hands: HandCounts
}

export interface ChatMessage {
  role: 'user' | 'assistant'
  content: string
}

/** Called with the whole text so far, each time more of it arrives. */
type OnText = (text: string) => void

/** Read an answer while it is being written. Axios cannot do this in a browser. */
async function streamText(path: string, body: unknown, onText: OnText): Promise<void> {
  const res = await fetch(`/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok || !res.body) {
    const detail: unknown = await res.json().then((d) => d?.detail, () => null)
    throw new ApiMessage(typeof detail === 'string' ? detail : '')
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    text += value
    onText(text)
  }
}

/** An explanation from the server that can be shown as it is. */
export class ApiMessage extends Error {}

export const aiApi = {
  status: () => api.get<{ enabled: boolean }>('/ai/status').then(r => r.data),
  /** The name of an added hand in both languages. */
  handName: (name: string) => api.post<Partial<Record<Language, string>>>('/ai/hand-name', { name }).then(r => r.data),
  /** Reuses the last recap until the scores change, unless asked for another. */
  recap: (language: Language, again: boolean, onText: OnText) => streamText('/ai/recap', { language, again }, onText),
  /** The conversation so far, ending with the question. */
  ask: (messages: ChatMessage[], onText: OnText) => streamText('/ai/ask', { messages }, onText),
  understandWin: (text: string) => api.post<WinGuess>('/ai/win', { text }).then(r => r.data),
}

export interface Session {
  id: number
  name: string
  created_at: string
  is_active: boolean
  round_count: number
  /** Changes whenever a round is added, removed or corrected. */
  revision: string
}

export const sessionsApi = {
  list: () => api.get<Session[]>('/sessions').then(r => r.data),
  active: () => api.get<Session | null>('/sessions/active').then(r => r.data),
  create: ({ name, personIds }: { name: string; personIds: number[] }) =>
    api.post<Session>('/sessions', { name, person_ids: personIds }).then(r => r.data),
  load: (id: number) => api.post<Session>(`/sessions/${id}/load`).then(r => r.data),
  rename: (id: number, name: string) => api.patch<Session>(`/sessions/${id}`, { name }).then(r => r.data),
  /** Sessions with rounds need the admin code. */
  delete: (id: number, adminCode?: string) => api.delete(`/sessions/${id}`, adminHeaders(adminCode)),
}
