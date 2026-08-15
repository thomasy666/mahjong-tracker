import { render } from '@testing-library/react'
import type { ReactElement, ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import i18n from '../i18n'

interface RenderOptions {
  /** Override the i18next language for this render. */
  lang?: 'en' | 'zh'
}

/**
 * Render a component wrapped in the app's providers (React Query + i18n).
 */
export function renderWithProviders(ui: ReactElement, options: RenderOptions = {}) {
  const queryClient = new QueryClient({
    // Keep tests quiet and deterministic.
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })

  if (options.lang) i18n.changeLanguage(options.lang)

  const utils = render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  )

  return { queryClient, ...utils }
}

/** Convenience wrapper for plain component trees. */
export function renderApp(ui: ReactNode, options: RenderOptions = {}) {
  return renderWithProviders(<>{ui}</>, options)
}
