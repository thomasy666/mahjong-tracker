import { describe, it, expect, vi, beforeEach } from 'vitest'
import { screen, waitFor, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

vi.mock('../api/client', async () => {
  const { testRules, testLibrary } = await import('./rules')
  return {
  playersApi: { list: vi.fn(), join: vi.fn() },
  peopleApi: { list: vi.fn(() => Promise.resolve([])), delete: vi.fn() },
  aiApi: { status: vi.fn(() => Promise.resolve({ enabled: false })), recap: vi.fn(), ask: vi.fn(), understandWin: vi.fn() },
  rulesApi: {
    get: vi.fn(() => Promise.resolve(testRules)), sets: vi.fn(() => Promise.resolve(testLibrary)),
    saveSet: vi.fn(), deleteSet: vi.fn(), use: vi.fn(),
  },
  roundsApi: { list: vi.fn(), create: vi.fn(), delete: vi.fn() },
  sessionsApi: { active: vi.fn(), list: vi.fn(), delete: vi.fn() },
  adminApi: { verify: vi.fn() },
}})

import { playersApi, roundsApi, sessionsApi, adminApi } from '../api/client'
import { renderWithProviders } from './render'
import { Drawer } from '../components/Drawer'
import { Modal } from '../components/Modal'
import { RoundHistory } from '../components/RoundHistory'
import { ScoreInput } from '../components/ScoreInput'
import { SessionManager } from '../components/SessionManager'

const players = [
  { id: 1, person_id: 1, name: 'Alice', color: '#000000', avatar_path: null, score: 0 },
  { id: 2, person_id: 2, name: 'Bob', color: '#111111', avatar_path: null, score: 0 },
  { id: 3, person_id: 3, name: 'Cara', color: '#222222', avatar_path: null, score: 0 },
]

beforeEach(() => {
  vi.mocked(playersApi.list).mockResolvedValue(players)
  vi.mocked(sessionsApi.active).mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 0, revision: '' })
  vi.mocked(adminApi.verify).mockResolvedValue({} as never)
})

async function verifyAdmin(code: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByPlaceholderText('Admin code'), code)
  return user
}

describe('Drawer lazy content', () => {
  it('does not mount children until first opened', () => {
    const { rerender } = renderWithProviders(
      <Drawer isOpen={false} onClose={() => {}} title="T"><p>contents</p></Drawer>,
    )
    expect(screen.queryByText('contents')).toBeNull()
    rerender(<Drawer isOpen onClose={() => {}} title="T"><p>contents</p></Drawer>)
    expect(screen.getByText('contents')).toBeInTheDocument()
  })

  it('Escape in a modal closes only the modal, not the drawer under it', () => {
    const closeDrawer = vi.fn()
    const closeModal = vi.fn()
    renderWithProviders(
      <Drawer isOpen onClose={closeDrawer} title="T">
        <Modal title="M" onClose={closeModal}><button>x</button></Modal>
      </Drawer>,
    )
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' })
    expect(closeModal).toHaveBeenCalledTimes(1)
    expect(closeDrawer).not.toHaveBeenCalled()
  })
})

describe('RoundHistory', () => {
  const rounds = [
    { id: 9, number: 2, recorder_id: null, recorder_ip: null, events: null, paid: [], created_at: '',
      scores: [{ player_id: 1, player_name: 'Alice', delta: -3 }, { player_id: 7, player_name: 'Gone', delta: 3 }] },
    { id: 4, number: 1, recorder_id: null, recorder_ip: null, events: null, paid: [], created_at: '',
      scores: [{ player_id: 1, player_name: 'Alice', delta: 5 }, { player_id: 2, player_name: 'Bob', delta: -5 }] },
  ]

  it('numbers rounds sequentially, shows removed players, and totals columns', async () => {
    vi.mocked(roundsApi.list).mockResolvedValue(rounds)
    renderWithProviders(<RoundHistory />)

    expect(await screen.findByRole('columnheader', { name: 'Gone' })).toHaveClass('line-through')
    const rowHeaders = screen.getAllByRole('rowheader').map((th) => th.textContent)
    expect(rowHeaders).toEqual(['2', '1', 'Total'])
    const totalRow = screen.getByRole('rowheader', { name: 'Total' }).closest('tr')!
    // Alice +2, Bob -5, Cara 0, Gone +3
    expect(Array.from(totalRow.querySelectorAll('td')).map((td) => td.textContent)).toEqual(['+2', '-5', '0', '+3'])
  })

  it('sends the verified admin code when undoing the last round', async () => {
    vi.mocked(roundsApi.list).mockResolvedValue(rounds)
    vi.mocked(roundsApi.delete).mockResolvedValue({} as never)
    renderWithProviders(<RoundHistory />)

    fireEvent.click(await screen.findByRole('button', { name: /Undo last round/ }))
    const user = await verifyAdmin('1234')
    await user.click(screen.getAllByRole('button', { name: 'Undo last round' }).at(-1)!)

    await waitFor(() => expect(roundsApi.delete).toHaveBeenCalledWith(9, '1234'))
  })
})

describe('ScoreInput helpers', () => {
  beforeEach(() => {
    localStorage.setItem('entryMode', 'manual')
    localStorage.setItem('mahjong_recorder_v1', JSON.stringify({ v: 1, recorders: { 'session:1': 1 } }))
  })

  it('flips the sign with the ± button and balances onto the empty player', async () => {
    renderWithProviders(<ScoreInput />)
    const user = userEvent.setup()
    const alice = await screen.findByLabelText('Alice')
    const bob = screen.getByLabelText('Bob')
    const cara = screen.getByLabelText('Cara')
    await waitFor(() => expect(alice).toBeEnabled())

    await user.type(alice, '6')
    await user.type(bob, '2')
    await user.click(screen.getByRole('button', { name: 'Flip sign for Bob' }))
    expect(bob).toHaveValue(-2)

    await user.click(screen.getByRole('button', { name: 'Balance' }))
    expect(cara).toHaveValue(-4)
    expect(screen.getByRole('button', { name: 'Submit' })).toBeEnabled()
  })

  it('keeps Submit disabled until something is entered', async () => {
    renderWithProviders(<ScoreInput />)
    await waitFor(() => expect(screen.getByLabelText('Alice')).toBeEnabled())
    expect(screen.getByRole('button', { name: 'Submit' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Balance' })).toBeDisabled()
  })
})

describe('SessionManager deletion', () => {
  it('asks for the admin code when the session has rounds and sends it', async () => {
    vi.mocked(sessionsApi.list).mockResolvedValue([
      { id: 5, name: 'Friday', created_at: '2026-01-01', is_active: false, round_count: 3, revision: '' },
    ])
    vi.mocked(sessionsApi.delete).mockResolvedValue({} as never)
    renderWithProviders(<SessionManager />)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete: Friday' }))
    expect(screen.getByText(/Delete "Friday" and its 3 rounds/)).toBeInTheDocument()
    const user = await verifyAdmin('8888')
    await user.click(screen.getByRole('button', { name: 'Delete' }))

    await waitFor(() => expect(sessionsApi.delete).toHaveBeenCalledWith(5, '8888'))
  })

  it('uses a plain confirm (no code) for an empty session', async () => {
    vi.mocked(sessionsApi.list).mockResolvedValue([
      { id: 6, name: 'Empty', created_at: '2026-01-01', is_active: false, round_count: 0, revision: '' },
    ])
    vi.mocked(sessionsApi.delete).mockResolvedValue({} as never)
    renderWithProviders(<SessionManager />)

    fireEvent.click(await screen.findByRole('button', { name: 'Delete: Empty' }))
    expect(screen.queryByPlaceholderText('Admin code')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(sessionsApi.delete).toHaveBeenCalledWith(6, undefined))
  })
})
