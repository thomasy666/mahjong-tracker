interface AvatarProps {
  name: string
  color: string
  avatarPath: string | null
  size?: 'xs' | 'sm' | 'md' | 'xl'
  /** Greyed out (e.g. a removed player). */
  muted?: boolean
}

const SIZES = { xs: 'w-6 h-6 text-xs', sm: 'w-8 h-8 text-sm', md: 'w-10 h-10 text-base', xl: 'w-32 h-32 text-5xl' }

/** A player's photo, or a colored circle with their initial. */
export function Avatar({ name, color, avatarPath, size = 'md', muted = false }: AvatarProps) {
  const base = `${SIZES[size]} shrink-0 rounded-full ${muted ? 'opacity-40 grayscale' : ''}`
  if (avatarPath) {
    return <img src={`/static/avatars/${avatarPath}`} alt="" className={`${base} object-cover`} />
  }
  return (
    <span
      aria-hidden="true"
      className={`${base} inline-flex items-center justify-center font-semibold`}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 18%, var(--color-white))`,
        color: `color-mix(in srgb, ${color} 75%, var(--color-stone-900))`,
      }}
    >
      {Array.from(name)[0]?.toUpperCase()}
    </span>
  )
}
