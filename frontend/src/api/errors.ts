import axios from 'axios'

/**
 * Safely extract a human-readable message from an Axios error.
 *
 * FastAPI returns `{ detail: string | { msg, ... }[] }`. We prefer that when
 * present; otherwise we fall back to the axios message, then a translated
 * default supplied by the caller.
 */
export function getErrorMessage(
  error: unknown,
  fallback: string,
): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as
      | { detail?: string | Array<{ msg?: string }> }
      | undefined

    const detail = data?.detail
    if (typeof detail === 'string' && detail.trim()) {
      return detail
    }
    if (Array.isArray(detail) && detail.length > 0) {
      const first = detail[0]?.msg
      if (first) return first
    }
    if (error.message && !error.response) {
      // Network-level failure (no response at all).
      return fallback
    }
  }
  if (error instanceof Error && error.message) {
    return error.message
  }
  return fallback
}

/** Localized message for a failed admin-code check (wrong code vs. throttled). */
export function adminErrorMessage(error: unknown, t: (key: string) => string): string {
  const status = axios.isAxiosError(error) ? error.response?.status : undefined
  if (status === 429) return t('tooManyAttempts')
  if (status === 401) return t('invalidCode')
  return getErrorMessage(error, t('saveError'))
}
