import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

interface DrawerProps {
  isOpen: boolean
  onClose: () => void
  title: string
  /** Localized label for the close button. */
  closeLabel?: string
  children: ReactNode
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * A responsive dialog: a bottom sheet on mobile, a right-hand side drawer on
 * desktop. It keeps the existing slide animations while adding proper dialog
 * semantics: a unique labelled title, `inert`/`aria-hidden` when closed so
 * hidden controls can't receive focus, and a Tab trap with focus restoration.
 */
export function Drawer({ isOpen, onClose, title, closeLabel = 'Close', children }: DrawerProps) {
  const titleId = useId()
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  // Escape to close.
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    if (isOpen) document.addEventListener('keydown', handleEsc)
    return () => document.removeEventListener('keydown', handleEsc)
  }, [isOpen, onClose])

  // Lock body scroll while open.
  useEffect(() => {
    if (isOpen) document.body.style.overflow = 'hidden'
    else document.body.style.overflow = ''
    return () => { document.body.style.overflow = '' }
  }, [isOpen])

  // Focus management: move focus to the close button on open, trap Tab within
  // the panel (listener is attached to the panel itself so it only fires while
  // focus is inside an open, non-inert drawer), and restore trigger focus on close.
  useEffect(() => {
    if (!isOpen) return
    const previouslyFocused = document.activeElement as HTMLElement | null

    closeBtnRef.current?.focus()

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const panel = e.currentTarget as HTMLElement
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

    const panel = closeBtnRef.current?.closest('[role="dialog"]') as HTMLElement | null
    panel?.addEventListener('keydown', handleKeyDown)
    return () => {
      panel?.removeEventListener('keydown', handleKeyDown)
      previouslyFocused?.focus()
    }
  }, [isOpen])

  return (
    <div className={`fixed inset-0 z-50 transition-opacity duration-300 ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />

      {/* Single responsive panel: bottom sheet on mobile, side drawer on desktop.
          Always rendered (flex) so the slide animation works; when closed it is
          moved off-screen and marked inert + aria-hidden so its controls are not
          focusable or announced. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        inert={!isOpen || undefined}
        aria-hidden={!isOpen || undefined}
        className={`absolute flex flex-col bg-white shadow-xl transition-transform duration-300 bottom-0 left-0 right-0 max-h-[70vh] rounded-t-2xl md:max-h-none md:rounded-none md:right-0 md:left-auto md:w-[400px] ${
          isOpen ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between p-4 border-b">
          <div className="w-12 h-1 bg-gray-300 rounded-full absolute top-2 left-1/2 -translate-x-1/2 md:hidden" />
          <h2 id={titleId} className="text-lg font-bold">{title}</h2>
          <button ref={closeBtnRef} onClick={onClose} aria-label={closeLabel} className="p-2 hover:bg-gray-100 rounded-full">✕</button>
        </div>
        <div className="flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  )
}
