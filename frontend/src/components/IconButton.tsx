import type { LucideIcon } from 'lucide-react'

interface IconButtonProps {
  icon: LucideIcon
  label: string
  isActive?: boolean
  onClick: () => void
}

export function IconButton({ icon: Icon, label, isActive, onClick }: IconButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      aria-pressed={isActive}
      className={`w-10 h-10 flex items-center justify-center rounded-lg border transition-colors duration-150 ${
        isActive
          ? 'bg-stone-900 border-stone-900 text-white'
          : 'bg-white border-stone-900/10 text-stone-500 hover:text-stone-900 hover:bg-stone-50'
      }`}
    >
      <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
    </button>
  )
}
