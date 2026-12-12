import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../api/client', () => ({
  playersApi: { list: vi.fn() },
  roundsApi: { list: vi.fn(), create: vi.fn(), undo: vi.fn(), update: vi.fn(), delete: vi.fn() },
  sessionsApi: { active: vi.fn(), list: vi.fn(), create: vi.fn() },
}))

import { playersApi, roundsApi, sessionsApi } from '../api/client'
import { renderWithProviders } from './render'
import { ScoreInput } from '../components/ScoreInput'
import { RoundEditor } from '../components/RoundEditor'
import { SessionManager } from '../components/SessionManager'

const players = ['Alice', 'Bob', 'Cara', 'Dan'].map((name, i) => ({
  id: i + 1, name, color: '#000000', avatar_path: null, score: 0,
}))
const round = { id: 7, number: 5, recorder_id: 1, recorder_ip: null, created_at: '', undo_token: 'tok', scores: [] }

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  localStorage.setItem('mahjong_recorder_v1', JSON.stringify({ v: 1, recorders: { 'session:1': 1 } }))
  vi.mocked(playersApi.list).mockResolvedValue(players)
  vi.mocked(sessionsApi.active).mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 4, revision: 'a' })
  vi.mocked(sessionsApi.list).mockResolvedValue([])
  vi.mocked(roundsApi.create).mockResolvedValue(round)
})

async function enterWin() {
  const user = userEvent.setup()
  renderWithProviders(<ScoreInput />)
  await waitFor(() => expect(screen.getByRole('button', { name: 'Won: Bob' })).toBeEnabled())
  await user.click(screen.getByRole('button', { name: 'Won: Bob' }))
  return user
}

describe('win entry', () => {
  it('records a win off a discard with the discarder paying', async () => {
    const user = await enterWin()
    await user.click(screen.getByRole('button', { name: 'Discarded: Dan' }))
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: '8' }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await waitFor(() => expect(roundsApi.create).toHaveBeenCalledWith(
      [{ player_id: 2, delta: 8 }, { player_id: 4, delta: -8 }], 1,
    ))
  })

  it('splits a self-drawn win between everyone', async () => {
    const user = await enterWin()
    await user.click(screen.getByRole('button', { name: 'Self-drawn' }))
    await user.type(screen.getByRole('spinbutton', { name: 'Points' }), '5')
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await waitFor(() => expect(vi.mocked(roundsApi.create).mock.calls[0][0].map((s) => s.delta)).toEqual([-5, 15, -5, -5]))
  })

  it('undoes right after recording without a code and restores the entry', async () => {
    vi.mocked(roundsApi.undo).mockResolvedValue({} as never)
    const user = await enterWin()
    await user.click(screen.getByRole('button', { name: 'Discarded: Dan' }))
    await user.click(screen.getByRole('button', { name: '8' }))
    await user.click(screen.getByRole('button', { name: 'Submit' }))
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(roundsApi.undo).toHaveBeenCalledWith(7, 'tok')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Winner: Bob' })).toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})

describe('RoundEditor', () => {
  it('saves only balanced scores, together with the admin code', async () => {
    vi.mocked(roundsApi.update).mockResolvedValue(round)
    const onClose = vi.fn()
    const user = userEvent.setup()
    renderWithProviders(
      <RoundEditor
        round={{ ...round, scores: [{ player_id: 1, player_name: 'Alice', delta: 8 }, { player_id: 2, player_name: 'Bob', delta: -8 }] }}
        onClose={onClose}
      />,
    )
    await user.type(screen.getByPlaceholderText('Admin code'), '8888')
    await user.clear(screen.getByLabelText('Alice'))
    await user.type(screen.getByLabelText('Alice'), '4')
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
    await user.clear(screen.getByLabelText('Bob'))
    await user.type(screen.getByLabelText('Bob'), '-4')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(roundsApi.update).toHaveBeenCalledWith(7, [{ player_id: 1, delta: 4 }, { player_id: 2, delta: -4 }], '8888')
  })
})

describe('new session', () => {
  it('keeps the same players by default', async () => {
    vi.mocked(sessionsApi.create).mockResolvedValue({} as never)
    const user = userEvent.setup()
    renderWithProviders(<SessionManager />)
    expect(await screen.findByRole('checkbox', { name: /Keep the same players/ })).toBeChecked()
    await user.type(screen.getByLabelText('New session name'), 'Night 2')
    await user.click(screen.getByRole('button', { name: 'New' }))
    await waitFor(() => expect(vi.mocked(sessionsApi.create).mock.calls[0][0]).toEqual({ name: 'Night 2', copyPlayers: true }))
  })
})
