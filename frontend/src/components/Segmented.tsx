interface SegmentedProps<T extends string> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
  /** Finger-sized, for switching whole views. */
  large?: boolean
}

/** A small segmented switch, e.g. Rounds | Chart or System | Light | Dark. */
export function Segmented<T extends string>({ label, value, options, onChange, large }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex p-0.5 rounded-md bg-stone-100 border border-stone-900/[0.06]">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`${large ? 'h-9 px-4 text-sm' : 'h-6 px-2.5 text-xs'} rounded transition-colors duration-150 ${
            value === o.value
              ? 'bg-white text-stone-900 shadow-[0_1px_2px_rgba(0,0,0,0.08)]'
              : 'text-stone-500 hover:text-stone-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
