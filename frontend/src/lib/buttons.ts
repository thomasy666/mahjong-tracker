/** Shared control styles so every screen uses the same look. */
const base =
  'inline-flex items-center justify-center gap-2 h-10 px-4 rounded-lg text-sm font-medium transition-colors duration-150 ease-out active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none'

export const btn = {
  primary: `${base} bg-stone-900 text-white hover:bg-stone-700`,
  secondary: `${base} bg-white text-stone-800 border border-stone-900/10 hover:bg-stone-100`,
  danger: `${base} bg-danger text-[#fff] hover:opacity-90`,
  ghost:
    'inline-flex items-center justify-center gap-1.5 h-8 px-2 rounded-md text-sm text-stone-500 transition-colors duration-150 hover:bg-stone-100 hover:text-stone-900 disabled:opacity-40',
}

export const inputClass =
  'w-full h-10 rounded-lg border border-stone-900/10 bg-white px-3 text-stone-900 placeholder:text-stone-400 transition-colors duration-150 focus:outline-none focus:border-felt focus:ring-2 focus:ring-felt/20 disabled:bg-stone-50 disabled:text-stone-400'
