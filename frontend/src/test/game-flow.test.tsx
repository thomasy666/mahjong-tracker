import { describe, it, expect, vi, beforeEach } from 'vitest'
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { RoundEvent } from '../lib/round'

let serverDraft: RoundEvent[] = []

vi.mock('../api/client', async () => {
  const { testRules, testLibrary } = await import('./rules')
  return {
  playersApi: { list: vi.fn(), join: vi.fn() },
  peopleApi: { list: vi.fn(() => Promise.resolve([])), delete: vi.fn(), update: vi.fn(), restore: vi.fn() },
  gameApi: { statistics: vi.fn(), standings: vi.fn(), allTime: vi.fn() },
  aiApi: { status: vi.fn(() => Promise.resolve({ enabled: false })), recap: vi.fn(), ask: vi.fn(), understandWin: vi.fn(), handName: vi.fn() },
  rulesApi: {
    get: vi.fn(() => Promise.resolve(testRules)), sets: vi.fn(() => Promise.resolve(testLibrary)),
    saveSet: vi.fn(), deleteSet: vi.fn(), use: vi.fn(),
  },
  roundsApi: {
    list: vi.fn(), create: vi.fn(), undo: vi.fn(), update: vi.fn(), delete: vi.fn(),
    draft: vi.fn(() => Promise.resolve([...serverDraft])),
    saveDraft: vi.fn((events: RoundEvent[]) => {
      serverDraft = [...events]
      return Promise.resolve(serverDraft)
    }),
  },
  sessionsApi: { active: vi.fn(), list: vi.fn(), create: vi.fn() },
  ApiMessage: class extends Error {},
}})

import { aiApi, ApiMessage, gameApi, peopleApi, playersApi, roundsApi, rulesApi, sessionsApi } from '../api/client'
import { renderWithProviders } from './render'
import { testLibrary } from './rules'
import type { RuleSet } from '../api/client'
import { ScoreInput } from '../components/ScoreInput'
import { HouseRules } from '../components/HouseRules'
import { PlayerManager } from '../components/PlayerManager'
import { RoundEditor } from '../components/RoundEditor'
import { AskChat } from '../components/AskChat'
import { Statistics } from '../components/Statistics'
import { SessionManager } from '../components/SessionManager'

const players = ['Alice', 'Bob', 'Cara', 'Dan'].map((name, i) => ({
  id: i + 1, person_id: i + 11, name, color: '#000000', avatar_path: null, score: 0,
}))
const round = { id: 7, number: 5, recorder_id: 1, recorder_ip: null, events: null, paid: [], created_at: '', undo_token: 'tok', scores: [] }

beforeEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
  localStorage.setItem('mahjong_recorder_v1', JSON.stringify({ v: 1, recorders: { 'session:1': 1 } }))
  serverDraft = []
  vi.mocked(playersApi.list).mockResolvedValue(players)
  vi.mocked(sessionsApi.active).mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 4, revision: 'a' })
  vi.mocked(sessionsApi.list).mockResolvedValue([])
  vi.mocked(roundsApi.draft).mockImplementation(() => Promise.resolve([...serverDraft]))
  vi.mocked(roundsApi.saveDraft).mockImplementation((events) => {
    serverDraft = [...events]
    return Promise.resolve(serverDraft)
  })
  vi.mocked(roundsApi.create).mockImplementation(() => {
    serverDraft = []
    return Promise.resolve(round)
  })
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

  it('shows live shared draft events to non-recorders without remove buttons', async () => {
    localStorage.setItem('mahjong_recorder_v1', JSON.stringify({ v: 1, recorders: {} }))
    serverDraft = [{ kind: 'win', player: 2, source: 4, points: 3, hands: [{ id: 'flush', name: '', count: 1 }] }]
    renderWithProviders(<ScoreInput />)
    expect(await screen.findByText('Bob won')).toBeInTheDocument()
    expect(screen.getByText('1st out')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Remove entry for Bob' })).toBeNull()
  })
})

const saved = (set: RuleSet) => ({
  ...testLibrary,
  sets: testLibrary.sets.some((s) => s.id === set.id)
    ? testLibrary.sets.map((s) => (s.id === set.id ? set : s))
    : [...testLibrary.sets, set],
})

describe('house rules', () => {
  it('saves changed points and added hands for everyone', async () => {
    vi.mocked(rulesApi.saveSet).mockImplementation((set) => Promise.resolve(saved(set)))
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    await user.click(await screen.findByRole('button', { name: /^All triplets/ }))
    await user.click(screen.getByRole('button', { name: 'One more: All triplets' }))
    // The example follows the hand being edited: 1 to win, 2 for triplets, 1 flower.
    expect(within(screen.getByRole('list', { name: 'Example, won off a discard' })).getAllByRole('listitem')
      .map((li) => li.textContent)).toEqual([
      'All triplets + FlowerDiscarder pays 4', 'All triplets + Flower + Win after a four of a kindDiscarder pays 7',
    ])
    await user.type(screen.getByLabelText('Add another hand'), 'Dragon')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Save rules' })).toBeNull())
    const sent = vi.mocked(rulesApi.saveSet).mock.calls[0][0].rules
    expect(sent.hands[0].points).toBe(2)
    expect(sent.hands.at(-1)).toMatchObject({ name: 'Dragon', points: 1 })
  })

  it('names an added hand in both languages', async () => {
    vi.mocked(aiApi.status).mockResolvedValueOnce({ enabled: true })
    vi.mocked(aiApi.handName).mockResolvedValue({ en: 'Golden hook', zh: '金钩' })
    vi.mocked(rulesApi.saveSet).mockImplementation((set) => Promise.resolve(saved(set)))
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    await user.type(await screen.findByLabelText('Add another hand'), '金钩钓')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByRole('button', { name: /^Golden hook/ })).toBeInTheDocument()
    // What was typed wins over the suggestion.
    expect(screen.getByLabelText('Chinese name')).toHaveValue('金钩钓')
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    await waitFor(() => expect(vi.mocked(rulesApi.saveSet).mock.calls[0][0].rules.hands.at(-1)).toMatchObject({
      name: '金钩钓', translations: { en: 'Golden hook', zh: '金钩钓' },
    }))
  })

  it('renames a hand that comes with the app', async () => {
    vi.mocked(rulesApi.saveSet).mockImplementation((set) => Promise.resolve(saved(set)))
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    await user.click(await screen.findByRole('button', { name: /^Flower/ }))
    expect(screen.getByLabelText('Chinese name')).toHaveValue('花牌')
    await user.clear(screen.getByLabelText('English name'))
    expect(screen.getByRole('button', { name: /^Flower/ })).toBeInTheDocument()
    await user.type(screen.getByLabelText('English name'), 'Blossom')
    expect(screen.getByRole('button', { name: /^Blossom/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save rules' }))
    await waitFor(() => expect(vi.mocked(rulesApi.saveSet).mock.calls[0][0].rules.hands.find((h) => h.id === 'flower')?.translations)
      .toEqual({ en: 'Blossom' }))
  })

  it('keeps unsaved edits to one set while looking at another', async () => {
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    await user.click(await screen.findByRole('button', { name: 'One more: Basic win' }))
    await user.click(screen.getByRole('button', { name: 'Sichuan, doubling' }))
    expect(screen.getByRole('button', { name: /^All one suit ?×4/ })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save rules' })).toBeNull()
    await user.click(screen.getByRole('button', { name: /^Standard, in use, not saved/ }))
    expect(screen.getByRole('button', { name: 'Save rules' })).toBeInTheDocument()
  })

  it('switches, copies and deletes sets', async () => {
    // Stands in for the server, so reloading the list shows what was done.
    let library = testLibrary
    const become = (next: typeof library) => Promise.resolve((library = next))
    vi.mocked(rulesApi.sets).mockImplementation(() => Promise.resolve(library))
    vi.mocked(rulesApi.saveSet).mockImplementation((set) => become({ ...library, sets: [...library.sets, set] }))
    vi.mocked(rulesApi.use).mockImplementation((id) => become({ ...library, active: id }))
    vi.mocked(rulesApi.deleteSet).mockImplementation((id) => become({ ...library, sets: library.sets.filter((s) => s.id !== id) }))
    const user = userEvent.setup()
    renderWithProviders(<HouseRules />)
    await user.click(await screen.findByRole('button', { name: 'Sichuan, doubling' }))

    await user.click(screen.getByRole('button', { name: 'New set' }))
    await waitFor(() => expect(rulesApi.saveSet).toHaveBeenCalled())
    expect(vi.mocked(rulesApi.saveSet).mock.calls[0][0]).toMatchObject({ name: 'Copy of Sichuan, doubling', rules: { max_points: 16 } })
    expect(await screen.findByRole('button', { name: 'Copy of Sichuan, doubling' })).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: 'Use this set' }))
    expect(vi.mocked(rulesApi.use).mock.calls[0][0]).toMatch(/^set-/)

    await user.click(await screen.findByRole('button', { name: 'Sichuan, doubling' }))
    await user.click(screen.getByRole('button', { name: 'Delete set' }))
    const dialog = screen.getByRole('dialog')
    expect(rulesApi.deleteSet).not.toHaveBeenCalled()
    await user.click(within(dialog).getByRole('button', { name: 'Delete set' }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Sichuan, doubling' })).toBeNull())
    vi.mocked(rulesApi.sets).mockImplementation(() => Promise.resolve(testLibrary))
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
      people: [{ ...stat, sessions: 3, total: 42, avatar_path: null }],
      rounds: [{
        id: 1, number: 5, session_id: 2, session_name: 'Night 2', scores: [{ player_id: 11, delta: 6 }], paid: [],
        events: [{ kind: 'win', player: 11, source: 'all', points: 6, hands: [] }],
      }],
    })
    const user = userEvent.setup()
    renderWithProviders(<Statistics onBack={() => {}} />)
    await user.click(screen.getByRole('radio', { name: 'All time' }))
    expect(await screen.findAllByText('+42')).toHaveLength(2)
    expect(screen.getAllByText(/Night 2 · Round 5/)[0]).toBeInTheDocument()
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

  it('writes answers as they arrive and remembers the conversation', async () => {
    vi.mocked(gameApi.standings).mockResolvedValue([{ id: 1, name: 'Cal', color: '#000000', avatar_path: null, removed: false, score: -4 }])
    let finish = () => {}
    vi.mocked(aiApi.ask).mockImplementationOnce((_, onText) => {
      onText('Mostly')
      return new Promise((resolve) => { finish = () => { onText('Mostly to Ben.'); resolve() } })
    })
    const user = userEvent.setup()
    renderWithProviders(<AskChat />)
    await user.click(await screen.findByRole('button', { name: 'Ask' }))
    await user.click(await screen.findByRole('button', { name: 'Who does Cal lose to most?' }))
    expect(await screen.findByText('Mostly')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Recap tonight' })).toBeDisabled()
    finish()
    expect(await screen.findByText('Mostly to Ben.')).toBeInTheDocument()

    vi.mocked(aiApi.ask).mockRejectedValueOnce(new ApiMessage('Used up for now.'))
    await user.type(screen.getByRole('textbox', { name: 'Ask a question' }), 'And Ann?{Enter}')
    expect(await screen.findByText('Used up for now.')).toBeInTheDocument()
    expect(vi.mocked(aiApi.ask).mock.calls[1][0]).toEqual([
      { role: 'user', content: 'Who does Cal lose to most?' },
      { role: 'assistant', content: 'Mostly to Ben.' },
      { role: 'user', content: 'And Ann?' },
    ])

    // A second recap is written anew; closing keeps the conversation.
    vi.mocked(aiApi.recap).mockImplementation(async (_, __, onText) => onText('What a night.'))
    await user.click(screen.getByRole('button', { name: 'Recap tonight' }))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Recap tonight' })).toBeEnabled())
    await user.click(screen.getByRole('button', { name: 'Recap tonight' }))
    expect(vi.mocked(aiApi.recap).mock.calls.map((c) => c[1])).toEqual([false, true])
    await user.keyboard('{Escape}')
    await user.click(await screen.findByRole('button', { name: 'Ask' }))
    expect(screen.getByText('Mostly to Ben.')).toBeInTheDocument()
  })
})
