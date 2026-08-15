import { useId } from 'react'

interface InlineFeedbackProps {
  /** The message to display. When null/empty, nothing is rendered (but the live region stays mounted). */
  message: string | null
  tone?: 'error' | 'success'
}

/**
 * A small inline, screen-reader-announced feedback line.
 *
 * The live region is always mounted so assistive technology announces changes;
 * when there is no message it renders an empty (visually hidden) region.
 */
export function InlineFeedback({ message, tone = 'error' }: InlineFeedbackProps) {
  const id = useId()
  return (
    <div
      id={id}
      role="status"
      aria-live="polite"
      className={`min-h-[1.25rem] text-sm ${message ? (tone === 'error' ? 'text-red-600' : 'text-green-600') : ''}`}
    >
      {message ?? '\u00A0'}
    </div>
  )
}
