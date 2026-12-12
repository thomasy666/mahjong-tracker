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
      aria-label={label}
      aria-pressed={isActive}
      className={`h-10 w-10 md:w-auto md:px-3 flex items-center justify-center gap-2 rounded-lg text-sm border transition-colors duration-150 ${
        isActive
          ? 'bg-stone-900 border-stone-900 text-white'
          : 'bg-white border-stone-900/10 text-stone-600 hover:text-stone-900 hover:bg-stone-50'
      }`}
    >
      <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
      <span className="hidden md:inline">{label}</span>
    </button>
  )
}
