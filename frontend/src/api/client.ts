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
  people: (Statistic & { sessions: number; total: number })[]
  rounds: { id: number; number: number; session_name: string | null; events: RoundEvent[] }[]
}

export const adminApi = {
  verify: (code: string) => api.post('/admin/verify', { code }),
  changeCode: (old_code: string, new_code: string) => api.patch('/admin/code', { old_code, new_code }),
}

/** Something in a winning hand that adds points. */
export interface HandRule {
  id: string
  /** Empty for built-in hands, which are translated by id. */
  name: string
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

export const rulesApi = {
  get: () => api.get<HouseRules>('/rules').then(r => r.data),
  save: (rules: HouseRules) => api.put<HouseRules>('/rules', rules).then(r => r.data),
}

/** What the AI understood of a spoken win; null where it was not said. */
export interface WinGuess {
  player: number
  source: Source | null
  hands: HandCounts
}

export const aiApi = {
  status: () => api.get<{ enabled: boolean }>('/ai/status').then(r => r.data),
  /** Reuses the last recap until the scores change, unless asked for another. */
  recap: (language: 'en' | 'zh', again: boolean) =>
    api.post<{ text: string }>('/ai/recap', { language, again }).then(r => r.data.text),
  ask: (question: string) => api.post<{ text: string }>('/ai/ask', { question }).then(r => r.data.text),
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
