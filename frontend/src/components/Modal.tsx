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

  // Escape dismissal (suppressed while locked).
  useEffect(() => {
    if (locked) return
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handleEsc)
    return () => document.removeEventListener('keydown', handleEsc)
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
      <div className="absolute inset-0 bg-black/50" onClick={() => !locked && onClose()} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="relative bg-white rounded-lg p-6 w-80 max-w-full shadow-xl"
      >
        <h3 id={titleId} className="text-lg font-bold mb-4">{title}</h3>
        {children}
      </div>
    </div>,
    document.body,
  )
}
