import { useTranslation } from 'react-i18next'
import { Minus, Plus } from 'lucide-react'

interface StepperProps {
  label: string
  value: number
  min?: number
  max?: number
  /** Shown instead of the number, which then can't be typed. */
  display?: string
  /** Shown for zero. */
  placeholder?: string
  onChange: (value: number) => void
}

const button =
  'w-11 h-11 shrink-0 inline-flex items-center justify-center text-stone-600 hover:bg-stone-100 hover:text-stone-900 transition-colors disabled:opacity-30 disabled:pointer-events-none'

/** A number with big − and + buttons; tap the number to type it. */
export function Stepper({ label, value, min = 0, max = 1000, display, placeholder, onChange }: StepperProps) {
  const { t } = useTranslation()
  const set = (n: number) => onChange(Math.min(Math.max(n, min), max))
  return (
    <div role="group" aria-label={label} className="inline-flex items-center shrink-0 rounded-lg border border-stone-900/10 bg-white overflow-hidden">
      <button type="button" onClick={() => set(value - 1)} disabled={value <= min} aria-label={t('oneLess', { name: label })} className={button}>
        <Minus size={18} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {display !== undefined
        ? <output className="w-14 text-center text-base font-medium tabular-nums">{display}</output>
        : (
          <input
            type="number"
            inputMode="numeric"
            aria-label={label}
            min={min}
            max={max}
            value={value || (placeholder ? '' : value)}
            placeholder={placeholder}
            onFocus={(e) => e.target.select()}
            onChange={(e) => set(Number.parseInt(e.target.value, 10) || 0)}
            className={`${placeholder ? 'w-20' : 'w-14'} h-11 bg-transparent text-center text-base font-medium tabular-nums placeholder:text-sm placeholder:font-normal placeholder:text-stone-500 focus:outline-none focus:bg-felt/10 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`}
          />
        )}
      <button type="button" onClick={() => set(value + 1)} disabled={value >= max} aria-label={t('oneMore', { name: label })} className={button}>
        <Plus size={18} strokeWidth={1.5} aria-hidden="true" />
      </button>
    </div>
  )
}
