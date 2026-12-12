import type { ReactNode } from 'react'

interface CardProps {
  title?: ReactNode
  /** Optional element on the right of the title row. */
  action?: ReactNode
  className?: string
  children: ReactNode
}

/** The standard white panel used on the main screen. */
export function Card({ title, action, className = '', children }: CardProps) {
  return (
    <section className={`bg-white rounded-xl border border-stone-900/[0.08] p-4 ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 min-h-7 mb-3">
          {title && <h2 className="text-sm font-semibold text-stone-900">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  )
}
