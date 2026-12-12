import axios from 'axios'

const api = axios.create({ baseURL: '/api' })

/** Header carrying the admin code for destructive endpoints (percent-encoded so any characters survive). */
const adminHeaders = (code?: string) =>
  code ? { headers: { 'X-Admin-Code': encodeURIComponent(code) } } : undefined

export interface Player {
  id: number
  name: string
  color: string
  avatar_path: string | null
  score: number
}

export interface Standing extends Player {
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
}

/** Returned only to the device that recorded the round. */
export interface RecordedRound extends Round {
  undo_token: string
}

export const playersApi = {
  list: () => api.get<Player[]>('/players').then(r => r.data),
  create: (name: string, color: string) => api.post<Player>('/players', { name, color }).then(r => r.data),
  update: (id: number, data: { name?: string; color?: string }) =>
    api.patch<Player>(`/players/${id}`, data).then(r => r.data),
  /** Players with history are hidden (not erased) and need the admin code. */
  delete: (id: number, adminCode?: string) => api.delete(`/players/${id}`, adminHeaders(adminCode)),
  isLocked: (id: number) => api.get<{ locked: boolean }>(`/players/${id}/locked`).then(r => r.data.locked),
  uploadAvatar: (id: number, file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    return api.post(`/players/${id}/avatar`, formData).then(r => r.data)
  },
}

export const roundsApi = {
  list: () => api.get<Round[]>('/rounds').then(r => r.data),
  create: (scores: { player_id: number; delta: number }[], recorder_id?: number) =>
    api.post<RecordedRound>('/rounds', { scores, recorder_id }).then(r => r.data),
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

export const adminApi = {
  verify: (code: string) => api.post('/admin/verify', { code }),
  changeCode: (old_code: string, new_code: string) => api.patch('/admin/code', { old_code, new_code }),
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
  create: ({ name, copyPlayers }: { name: string; copyPlayers: boolean }) =>
    api.post<Session>('/sessions', { name, copy_players: copyPlayers }).then(r => r.data),
  load: (id: number) => api.post<Session>(`/sessions/${id}/load`).then(r => r.data),
  rename: (id: number, name: string) => api.patch<Session>(`/sessions/${id}`, { name }).then(r => r.data),
  /** Sessions with rounds need the admin code. */
  delete: (id: number, adminCode?: string) => api.delete(`/sessions/${id}`, adminHeaders(adminCode)),
}
