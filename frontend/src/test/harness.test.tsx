import { describe, it, expect } from 'vitest'
import { renderWithProviders } from './render'

function Probe() {
  return <div data-testid="probe">hello</div>
}

describe('test harness', () => {
  it('renders a component through the shared providers', () => {
    const { getByTestId } = renderWithProviders(<Probe />)
    expect(getByTestId('probe')).toBeInTheDocument()
  })

  it('supports switching the i18n language', () => {
    const { getByTestId } = renderWithProviders(<Probe />, { lang: 'zh' })
    expect(getByTestId('probe')).toBeInTheDocument()
  })
})
