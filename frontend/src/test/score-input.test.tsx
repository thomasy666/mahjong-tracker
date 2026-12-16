import { beforeEach, describe, it, expect, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import i18n from '../i18n'
import type { RoundEvent } from '../lib/round'

// Mock the API client so tests never hit the network. The module is imported by
// ScoreInput, so we must mock it before that import resolves.
vi.mock('../api/client', async () => {
  const { testRules, testLibrary } = await import('./rules')
  return {
  playersApi: { list: vi.fn() },
  aiApi: { status: vi.fn(() => Promise.resolve({ enabled: false })), recap: vi.fn(), ask: vi.fn(), understandWin: vi.fn() },
  rulesApi: {
    get: vi.fn(() => Promise.resolve(testRules)), sets: vi.fn(() => Promise.resolve(testLibrary)),
    saveSet: vi.fn(), deleteSet: vi.fn(), use: vi.fn(),
  },
  roundsApi: {
    create: vi.fn(),
    draft: vi.fn(() => Promise.resolve([])),
    saveDraft: vi.fn((events: RoundEvent[]) => Promise.resolve(events)),
  },
  sessionsApi: { active: vi.fn() },
}})

import { playersApi, roundsApi, sessionsApi } from '../api/client'
import { renderWithProviders } from './render'
import { ScoreInput } from '../components/ScoreInput'

const mockPlayers = vi.mocked(playersApi.list)
const mockCreate = vi.mocked(roundsApi.create)
const mockActive = vi.mocked(sessionsApi.active)

function seedStorage(map: Record<string, number>) {
  localStorage.setItem(
    'mahjong_recorder_v1',
    JSON.stringify({ v: 1, recorders: map }),
  )
}

describe('ScoreInput recorder gating', () => {
  beforeEach(() => localStorage.setItem('entryMode', 'manual'))

  it('disables score entry when the stored recorder no longer exists in the session', async () => {
    mockActive.mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 0, revision: '' })
    // Only player id 1 exists; the stored recorder for session:1 is the stale id 99.
    mockPlayers.mockResolvedValue([{ id: 1, person_id: 1, name: 'Alice', color: '#000', avatar_path: null, score: 0 }])
    seedStorage({ 'session:1': 99 })

    renderWithProviders(<ScoreInput />)

    // The stale recorder is not a valid current-session player, so the UI shows
    // recorder selection and score inputs are disabled.
    await waitFor(() => {
      expect(document.querySelector('input[type="number"]')).not.toBeNull()
    })
    const input = document.querySelector<HTMLInputElement>('input[type="number"]')
    expect(input!.disabled).toBe(true)
  })

  it('enables score entry when the stored recorder is a valid session player', async () => {
    mockActive.mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 0, revision: '' })
    mockPlayers.mockResolvedValue([{ id: 1, person_id: 1, name: 'Alice', color: '#000', avatar_path: null, score: 0 }])
    seedStorage({ 'session:1': 1 })

    renderWithProviders(<ScoreInput />)

    await waitFor(() => {
      expect(document.querySelector('input[type="number"]')).not.toBeNull()
    })
    const input = document.querySelector<HTMLInputElement>('input[type="number"]')
    expect(input!.disabled).toBe(false)
  })

  it('includes the current recorder id when submitting a round', async () => {
    mockActive.mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 0, revision: '' })
    mockPlayers.mockResolvedValue([
      { id: 1, person_id: 1, name: 'Alice', color: '#000', avatar_path: null, score: 0 },
      { id: 2, person_id: 2, name: 'Bob', color: '#111', avatar_path: null, score: 0 },
    ])
    mockCreate.mockResolvedValue({ id: 1, number: 1, recorder_id: 1, recorder_ip: null, events: null, paid: [], created_at: '', scores: [], undo_token: 'tok' })
    seedStorage({ 'session:1': 1 })

    renderWithProviders(<ScoreInput />)
    await waitFor(() => {
      expect(document.querySelectorAll('input[type="number"]').length).toBe(2)
    })

    const user = userEvent.setup()
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="number"]')
    // Alice +8, Bob -8 (zero-sum).
    await user.clear(inputs[0])
    await user.type(inputs[0], '8')
    await user.clear(inputs[1])
    await user.type(inputs[1], '-8')

    const submit = screen.getByRole('button', { name: 'Submit' })
    expect(submit).toBeEnabled()
    await user.click(submit)

    await waitFor(() => {
      expect(mockCreate).toHaveBeenCalledWith(
        [{ player_id: 1, delta: 8 }, { player_id: 2, delta: -8 }],
        1, // the current recorder id
        undefined, // typed by hand, so no wins to store
      )
    })
  })

  it('switches language without breaking the recorder UI', async () => {
    mockActive.mockResolvedValue({ id: 1, name: 'S', created_at: '', is_active: true, round_count: 0, revision: '' })
    mockPlayers.mockResolvedValue([{ id: 1, person_id: 1, name: 'Alice', color: '#000', avatar_path: null, score: 0 }])
    seedStorage({ 'session:1': 1 })

    renderWithProviders(<ScoreInput />, { lang: 'zh' })
    await i18n.changeLanguage('zh')

    // The recorder lock label is translated and the input stays enabled.
    expect(await screen.findByText(/记录者/)).toBeInTheDocument()
    const input = document.querySelector<HTMLInputElement>('input[type="number"]')
    expect(input!.disabled).toBe(false)
  })
})
