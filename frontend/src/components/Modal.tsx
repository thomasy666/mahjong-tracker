import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface ModalProps {
  title: string
  onClose: () => void
  /**
   * When true, Escape and backdrop clicks are ignored. Use while a
   * destructive operation is pending so the modal cannot be dismissed mid-flight.
   */
  locked?: boolean
  children: ReactNode
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * A centered dialog rendered into document.body via a portal.
 *
 * Portaling is required because the app's drawers use CSS transforms, which
 * turn them into the containing block for `position: fixed` descendants — a
 * modal rendered inside a drawer would otherwise cover only the drawer panel.
 */
export function Modal({ title, onClose, locked = false, children }: ModalProps) {
  const titleId = useId()
  const panelRef = useRef<HTMLDivElement>(null)

  // Escape dismissal (suppressed while locked). Listens in the capture phase and
  // marks the event handled, so a drawer underneath doesn't close as well.
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      if (!locked) onClose()
    }
    document.addEventListener('keydown', handleEsc, true)
    return () => document.removeEventListener('keydown', handleEsc, true)
  }, [locked, onClose])

  // Focus management: move focus into the modal on open, trap Tab within it,
  // and restore focus to the triggering control on close.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    const panel = panelRef.current

    const first = panel?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || !panel) return
      const focusable = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
        (el) => !el.hasAttribute('disabled'),
      )
      if (focusable.length === 0) {
        e.preventDefault()
        return
      }
      const firstEl = focusable[0]
      const lastEl = focusable[focusable.length - 1]
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault()
        lastEl.focus()
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault()
        firstEl.focus()
      }
    }

    panel?.addEventListener('keydown', handleKeyDown)
    return () => {
      panel?.removeEventListener('keydown', handleKeyDown)
      previouslyFocused?.focus()
    }
  }, [])

  return createPortal(
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-stone-950/40" onClick={() => !locked && onClose()} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-white rounded-2xl p-6 w-full max-w-sm shadow-[0_8px_24px_rgba(0,0,0,0.08)]"
      >
        <h3 id={titleId} className="text-base font-semibold mb-3">{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  )
}
