import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../api/client', async () => {
  const { testRules } = await import('./rules')
  return {
  playersApi: { list: vi.fn(), join: vi.fn() },
  peopleApi: { list: vi.fn(() => Promise.resolve([])), delete: vi.fn(), update: vi.fn(), restore: vi.fn() },
  gameApi: { statistics: vi.fn(), standings: vi.fn(), allTime: vi.fn() },
  aiApi: { status: vi.fn(() => Promise.resolve({ enabled: false })), recap: vi.fn(), ask: vi.fn(), understandWin: vi.fn() },
  rulesApi: { get: vi.fn(() => Promise.resolve(testRules)), save: vi.fn() },
  roundsApi: { list: vi.fn(), create: vi.fn(), undo: vi.fn(), update: vi.fn(), delete: vi.fn() },
  sessionsApi: { active: vi.fn(), list: vi.fn(), create: vi.fn() },
}})

import { aiApi, gameApi, peopleApi, playersApi, roundsApi, rulesApi, sessionsApi } from '../api/client'
import { renderWithProviders } from './render'
import { ScoreInput } from '../components/ScoreInput'
import { HouseRules } from '../components/HouseRules'
import { PlayerManager } from '../components/PlayerManager'
import { RoundEditor } from '../components/RoundEditor'
import { Statistics } from '../components/Statistics'
import { SessionManager } from '../components/SessionManager'

const players = ['Alice', 'Bob', 'Cara', 'Dan'].map((name, i) => ({
  id: i + 1, person_id: i + 11, name, color: '#000000', avatar_path: null, score: 0,
}))
const round = { id: 7, number: 5, recorder_id: 1, recorder_ip: null, events: null, created_at: '', undo_token: 'tok', scores: [] }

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
  const click = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) =>
    user.click(screen.getByRole('button', { name }))

  it('works out the points from the hand', async () => {
    const user = await enterWin()
    await click(user, 'Discarded: Dan')
    await click(user, /^All one suit/)
    await click(user, /^Flower/)
    await click(user, /^Flower/)
    expect(screen.getByRole('spinbutton', { name: 'Points' })).toHaveValue(6)
    await click(user, 'One less: Flower')
    await click(user, 'Record win')
    await click(user, 'Out of tiles')
    await waitFor(() => expect(roundsApi.create).toHaveBeenCalledWith(
      [{ player_id: 1, delta: 0 }, { player_id: 2, delta: 5 }, { player_id: 3, delta: 0 }, { player_id: 4, delta: -5 }], 1,
      [{
        kind: 'win', player: 2, source: 4, points: 5,
        hands: [{ id: 'flush', name: '', count: 1 }, { id: 'flower', name: '', count: 1 }],
      }],
    ))
  })

  it('plays on after a win, and winners no longer pay', async () => {
    const user = await enterWin()
    await click(user, 'Self-drawn')
    await click(user, 'Record win')
    expect(screen.getByText('1st out')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /: Bob$/ })).toBeNull()
    await click(user, 'Won: Alice')
    await click(user, 'Self-drawn')
    await click(user, /^Seven pairs/)
    await click(user, 'Record win')
    await click(user, 'Won: Cara')
    await click(user, 'Discarded: Dan')
    await click(user, 'Record win')
    await click(user, 'Finish round')
    // Bob +3; Alice -1 +8; Cara -1 -4 +1; Dan -1 -4 -1
    await waitFor(() => expect(vi.mocked(roundsApi.create).mock.calls[0][0].map((s) => s.delta)).toEqual([7, 3, -4, -6]))
  })

  it('keeps the round through a reload, and wins can be removed', async () => {
    const user = await enterWin()
    await click(user, 'Discarded: Dan')
    await click(user, 'Record win')
    cleanup()
    renderWithProviders(<ScoreInput />)
    expect(await screen.findByText('Bob won')).toBeInTheDocument()
    await click(user, 'Remove entry for Bob')
    expect(screen.getByRole('button', { name: 'Won: Bob' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Out of tiles' })).toBeDisabled()
  })

  it('records a payment without ending anyone\'s round', async () => {
    const user = await enterWin()
    await click(user, 'Cancel')
    await click(user, 'Extra payment')
    await click(user, 'Gets paid: Cara')
    await click(user, 'Pays: Dan')
    await click(user, '2')
    await click(user, 'Record payment')
    expect(screen.getByRole('button', { name: 'Won: Cara' })).toBeEnabled()
    await click(user, 'Out of tiles')
    await waitFor(() => expect(vi.mocked(roundsApi.create).mock.calls[0][0].map((s) => s.delta)).toEqual([0, 0, 2, -2]))
  })

  it('undoes right after recording without a code and restores the round', async () => {
    vi.mocked(roundsApi.undo).mockResolvedValue({} as never)
    const user = await enterWin()
    await click(user, 'Discarded: Dan')
    await click(user, 'Record win')
    await click(user, 'Out of tiles')
    await user.click(await screen.findByRole('button', { name: 'Undo' }))
    expect(roundsApi.undo).toHaveBeenCalledWith(7, 'tok')
    expect(await screen.findByText('Bob won')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })
})

describe('house rules', () => {
  it('saves changed points and added hands for everyone', async () => {
    vi.mocked(rulesApi.save).mockImplementation((r) => Promise.resolve(r))
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    await user.clear(await screen.findByRole('spinbutton', { name: 'All triplets' }))
    await user.type(screen.getByRole('spinbutton', { name: 'All triplets' }), '2')
    await user.type(screen.getByLabelText('Add another hand'), 'Dragon')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save rules' })).toBeNull())
    const sent = vi.mocked(rulesApi.save).mock.calls[0][0]
    expect(sent.hands[0].points).toBe(2)
    expect(sent.hands.at(-1)).toMatchObject({ name: 'Dragon', points: 1 })
  })

  it('starts from a ready-made set, saved only when asked', async () => {
    vi.mocked(rulesApi.save).mockImplementation((r) => Promise.resolve(r))
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    const sichuan = await screen.findByRole('button', { name: 'Sichuan, doubling' })
    await user.click(sichuan)
    expect(sichuan).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('combobox', { name: 'All one suit' })).toHaveDisplayValue('×4')
    expect(rulesApi.save).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    await waitFor(() => expect(vi.mocked(rulesApi.save).mock.calls[0][0].max_points).toBe(16))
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

describe('people', () => {
  const people = [
    ...players.map((p) => ({ ...p, id: p.person_id, rounds: 4, playing: true, deleted: false })),
    { id: 20, name: 'Eve', color: '#000000', avatar_path: null, rounds: 9, playing: false, deleted: false },
    { id: 21, name: 'Typo', color: '#000000', avatar_path: null, rounds: 0, playing: false, deleted: false },
    { id: 22, name: 'Gone', color: '#000000', avatar_path: null, rounds: 3, playing: false, deleted: true },
  ]
  beforeEach(() => { vi.mocked(peopleApi.list).mockResolvedValue(people) })

  it('starts a session with the same people, or whoever is picked', async () => {
    vi.mocked(sessionsApi.create).mockResolvedValue({} as never)
    const user = userEvent.setup()
    renderWithProviders(<SessionManager />)
    await waitFor(() => expect(screen.getByRole('button', { name: /Dan/ })).toHaveAttribute('aria-pressed', 'true'))
    await user.click(screen.getByRole('button', { name: /Bob/ }))
    await user.click(screen.getByRole('button', { name: /Eve/ }))
    await user.type(screen.getByLabelText('New session name'), 'Night 2')
    await user.click(screen.getByRole('button', { name: 'Start with 4 players' }))
    await waitFor(() => expect(vi.mocked(sessionsApi.create).mock.calls[0][0]).toEqual({ name: 'Night 2', personIds: [11, 13, 14, 20] }))
  })

  it('adds someone who played before, and brings back someone deleted', async () => {
    vi.mocked(playersApi.join).mockResolvedValue({} as never)
    vi.mocked(peopleApi.restore).mockResolvedValue({} as never)
    const user = userEvent.setup()
    renderWithProviders(<PlayerManager />)
    await user.click(await screen.findByRole('button', { name: 'Add: Eve' }))
    expect(vi.mocked(playersApi.join).mock.calls[0][0]).toBe(20)
    expect(screen.queryByRole('button', { name: 'Add: Gone' })).toBeNull()
    await user.click(screen.getByText('Deleted (1)'))
    await user.click(screen.getByRole('button', { name: 'Bring back: Gone' }))
    expect(vi.mocked(peopleApi.restore).mock.calls[0][0]).toBe(22)
  })

  it('edits a name and color, and needs the code to delete someone with rounds', async () => {
    vi.mocked(peopleApi.update).mockResolvedValue({} as never)
    vi.mocked(peopleApi.delete).mockResolvedValue({} as never)
    const user = userEvent.setup()
    renderWithProviders(<PlayerManager />)
    await user.click(await screen.findByRole('button', { name: 'Edit person: Eve' }))
    await user.clear(screen.getByLabelText('Name'))
    await user.type(screen.getByLabelText('Name'), 'Evie')
    await user.click(screen.getByRole('radio', { name: '#7e22ce' }))
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(peopleApi.update).toHaveBeenCalledWith(20, { name: 'Evie', color: '#7e22ce' }))

    await user.click(await screen.findByRole('button', { name: 'Edit person: Eve' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
    await user.type(screen.getByLabelText('Admin code'), '8888')
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(peopleApi.delete).toHaveBeenCalledWith(20, '8888'))
  })
})

describe('statistics', () => {
  it('switches to results across all sessions', async () => {
    const stat = { id: 11, name: 'Alice', color: '#000000', removed: false, rounds: 2, win_rate: 50, avg: 1, best: 6, worst: -4 }
    vi.mocked(gameApi.statistics).mockResolvedValue([])
    vi.mocked(gameApi.standings).mockResolvedValue([])
    vi.mocked(roundsApi.list).mockResolvedValue([])
    vi.mocked(gameApi.allTime).mockResolvedValue({
      people: [{ ...stat, sessions: 3, total: 42 }],
      rounds: [{ id: 1, number: 5, session_name: 'Night 2', events: [{ kind: 'win', player: 11, source: 'all', points: 6, hands: [] }] }],
    })
    const user = userEvent.setup()
    renderWithProviders(<Statistics />)
    await user.click(screen.getByRole('radio', { name: 'All time' }))
    expect(await screen.findByText('+42')).toBeInTheDocument()
    expect(screen.getByText(/Night 2, Round 5/)).toBeInTheDocument()
  })
})

describe('AI', () => {
  beforeEach(() => { vi.mocked(aiApi.status).mockResolvedValue({ enabled: true }) })

  it('fills in a spoken win, to be checked before recording', async () => {
    vi.mocked(aiApi.understandWin).mockResolvedValue({ player: 2, source: 4, hands: { flush: 1, flower: 2 } })
    const user = userEvent.setup()
    renderWithProviders(<ScoreInput />)
    await user.click(await screen.findByRole('button', { name: 'Say it' }))
    await user.type(screen.getByRole('textbox', { name: 'Say it' }), 'Bob won off Dan, one suit, two flowers{Enter}')
    expect(await screen.findByRole('button', { name: 'Winner: Bob' })).toBeInTheDocument()
    expect(screen.getByRole('spinbutton', { name: 'Points' })).toHaveValue(6)
    expect(screen.queryByText('Bob won')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Record win' }))
    expect(screen.getByText('Bob won')).toBeInTheDocument()

    // The same winner again is refused, since they are already out.
    await user.click(screen.getByRole('button', { name: 'Say it' }))
    await user.type(screen.getByRole('textbox', { name: 'Say it' }), 'Bob again{Enter}')
    expect(await screen.findByText('Bob already won this round')).toBeInTheDocument()
    expect(roundsApi.create).not.toHaveBeenCalled()
  })

  it('answers questions and writes recaps', async () => {
    vi.mocked(gameApi.statistics).mockResolvedValue([])
    vi.mocked(aiApi.ask).mockResolvedValue('Mostly to Ben.')
    vi.mocked(aiApi.recap).mockResolvedValue('What a night.')
    const user = userEvent.setup()
    renderWithProviders(<Statistics />)
    await user.type(await screen.findByLabelText('Ask about the scores'), 'Who beats Ann?')
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByText('Mostly to Ben.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Write a recap of this session' }))
    expect(await screen.findByText('What a night.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Write another one' }))
    await waitFor(() => expect(aiApi.recap).toHaveBeenLastCalledWith('en', true))
  })
})
