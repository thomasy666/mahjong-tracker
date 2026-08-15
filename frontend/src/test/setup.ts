import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'
import i18n from '../i18n'

afterEach(() => {
  // Vitest does not enable globals, so testing-library's automatic cleanup
  // is not registered; clean up manually between tests.
  cleanup()
  // The i18next instance is a module-level singleton; reset language and
  // clear persisted preferences so tests do not leak state into each other.
  i18n.changeLanguage('en')
  localStorage.clear()
})
