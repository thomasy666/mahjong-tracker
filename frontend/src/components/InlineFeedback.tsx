import { useId } from 'react'

interface InlineFeedbackProps {
  /** The message to display. When null/empty, nothing is rendered (but the live region stays mounted). */
  message: string | null
  tone?: 'error' | 'success'
  /** Render as a span on the same line as surrounding text. */
  inline?: boolean
}

/**
 * A small inline, screen-reader-announced feedback line.
 *
 * The live region is always mounted so assistive technology announces changes;
 * when there is no message it renders an empty (visually hidden) region.
 */
export function InlineFeedback({ message, tone = 'error', inline = false }: InlineFeedbackProps) {
  const id = useId()
  const Tag = inline ? 'span' : 'div'
  return (
    <Tag
      id={id}
      role="status"
      aria-live="polite"
      className={`${inline ? 'ml-3' : 'min-h-[1.25rem]'} text-sm ${message ? (tone === 'error' ? 'text-danger' : 'text-up') : ''}`}
    >
      {message ?? (inline ? '' : '\u00A0')}
    </Tag>
  )
}
