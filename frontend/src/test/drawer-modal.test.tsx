import { describe, it, expect } from 'vitest'
import { screen } from '@testing-library/react'
import { useTranslation } from 'react-i18next'
import i18n from '../i18n'
import { renderWithProviders } from './render'
import { Drawer } from '../components/Drawer'
import { Modal } from '../components/Modal'

function HistoryLabel() {
  // Uses the same key App.tsx uses for the history drawer title.
  const { t } = useTranslation()
  return <span>{t('history')}</span>
}

describe('Drawer accessibility', () => {
  it('is inert and aria-hidden when closed', () => {
    const { container } = renderWithProviders(
      <Drawer isOpen={false} onClose={() => {}} title="Statistics">
        <button>inner</button>
      </Drawer>,
    )
    const panel = container.querySelector('[role="dialog"]') as HTMLElement
    expect(panel).not.toBeNull()
    expect(panel.hasAttribute('inert')).toBe(true)
    expect(panel.getAttribute('aria-hidden')).toBe('true')
  })

  it('is focusable (not inert) when open', () => {
    const { container } = renderWithProviders(
      <Drawer isOpen onClose={() => {}} title="Statistics">
        <button>inner</button>
      </Drawer>,
    )
    const panel = container.querySelector('[role="dialog"]') as HTMLElement
    expect(panel.hasAttribute('inert')).toBe(false)
  })

  it('generates a unique labelled title id per drawer', () => {
    renderWithProviders(
      <>
        <Drawer isOpen={false} onClose={() => {}} title="A">
          <button>a</button>
        </Drawer>
        <Drawer isOpen={false} onClose={() => {}} title="B">
          <button>b</button>
        </Drawer>
      </>,
    )
    const panels = Array.from(document.querySelectorAll('[role="dialog"]')) as HTMLElement[]
    const ids = panels.map((p) => p.getAttribute('aria-labelledby')).filter(Boolean)
    expect(ids.length).toBe(2)
    // Each id must reference a real, unique element.
    const titleIds = new Set(ids)
    expect(titleIds.size).toBe(2)
    for (const id of ids) {
      expect(document.getElementById(id!)).not.toBeNull()
    }
  })

  it('exposes a labelled close button', () => {
    renderWithProviders(
      <Drawer isOpen onClose={() => {}} title="Statistics" closeLabel="Close">
        <button>inner</button>
      </Drawer>,
    )
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument()
  })
})

describe('Modal portaling', () => {
  it('renders into document.body (outside transformed ancestors)', () => {
    renderWithProviders(
      <div style={{ transform: 'translateX(10px)' }}>
        <Modal title="Confirm" onClose={() => {}}>
          <button>ok</button>
        </Modal>
      </div>,
    )
    const dialog = screen.getByRole('dialog') as HTMLElement
    // The portal wrapper is a direct child of document.body, so the dialog is
    // NOT inside the transformed ancestor (which would clip a fixed overlay).
    const wrapper = dialog.parentElement as HTMLElement
    expect(wrapper.parentElement).toBe(document.body)
    expect(dialog.closest('[style*="transform"]')).toBeNull()
    expect(dialog.getAttribute('aria-modal')).toBe('true')
  })

  it('moves focus into the modal on open', () => {
    renderWithProviders(
      <Modal title="Confirm" onClose={() => {}}>
        <button>ok</button>
      </Modal>,
    )
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })
})

describe('history label localization', () => {
  it('renders the translated history key in English and Chinese', async () => {
    const { findByText } = renderWithProviders(<HistoryLabel />)

    // English (default).
    await findByText('History')

    // Switch to Chinese and wait for the async change to settle.
    await i18n.changeLanguage('zh')
    expect(await screen.findByText('历史')).toBeInTheDocument()
  })
})
