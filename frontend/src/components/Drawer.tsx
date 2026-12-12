import { useEffect, useId, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { X } from 'lucide-react'

interface DrawerProps {
  isOpen: boolean
  onClose: () => void
  title: string
  /** Localized label for the close button. */
  closeLabel?: string
  /** More room on desktop. */
  wide?: boolean
  children: ReactNode
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

/**
 * A responsive dialog: a bottom sheet on mobile, a right-hand side drawer on
 * desktop. It keeps the existing slide animations while adding proper dialog
 * semantics: a unique labelled title, `inert`/`aria-hidden` when closed so
 * hidden controls can't receive focus, and a Tab trap with focus restoration.
 */
export function Drawer({ isOpen, onClose, title, closeLabel = 'Close', wide = false, children }: DrawerProps) {
  const titleId = useId()
  const closeBtnRef = useRef<HTMLButtonElement>(null)

  // Mount children only while open (and during the close animation), so
  // closed drawers don't fetch or re-render their contents in the background.
  const [mounted, setMounted] = useState(isOpen)
  if (isOpen && !mounted) setMounted(true)

  // Escape to close.
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      // A modal or inline editor on top already handled this Escape.
      if (e.key === 'Escape' && !e.defaultPrevented) onClose()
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
    <div className={`fixed inset-0 z-50 transition-opacity duration-300 ease-out ${isOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-stone-950/40" onClick={onClose} aria-hidden="true" />

      {/* Single responsive panel: bottom sheet on mobile, side drawer on desktop.
          Always rendered (flex) so the slide animation works; when closed it is
          moved off-screen and marked inert + aria-hidden so its controls are not
          focusable or announced. */}
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        inert={!isOpen || undefined}
        onTransitionEnd={(e) => {
          if (!isOpen && e.target === e.currentTarget && e.propertyName === 'transform') setMounted(false)
        }}
        aria-hidden={!isOpen || undefined}
        className={`absolute flex flex-col bg-white shadow-[0_8px_24px_rgba(0,0,0,0.08)] transition-transform duration-300 ease-out bottom-0 left-0 right-0 max-h-[85dvh] rounded-t-2xl md:top-0 md:max-h-none md:rounded-none md:right-0 md:left-auto ${wide ? 'md:w-[520px]' : 'md:w-[400px]'} ${
          isOpen ? 'translate-y-0 md:translate-x-0' : 'translate-y-full md:translate-y-0 md:translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between h-14 shrink-0 px-5 border-b border-stone-900/[0.07]">
          <div className="w-12 h-1 bg-stone-300 rounded-full absolute top-2 left-1/2 -translate-x-1/2 md:hidden" />
          <h2 id={titleId} className="text-base font-semibold">{title}</h2>
          <button ref={closeBtnRef} onClick={onClose} aria-label={closeLabel} className="w-8 h-8 inline-flex items-center justify-center rounded-md text-stone-500 hover:bg-stone-100 hover:text-stone-900 transition-colors"><X size={18} strokeWidth={1.5} aria-hidden="true" /></button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">{mounted && children}</div>
      </div>
    </div>
  )
}
