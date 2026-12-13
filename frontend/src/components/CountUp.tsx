import { useEffect, useState } from 'react'
import { formatSigned, scoreColor } from '../lib/format'

const DURATION = 900

interface Count { value: number; from: number; progress: number }

const between = ({ value, from, progress }: Count) => Math.round(from + (value - from) * (1 - (1 - progress) ** 3))

/** A total that counts to its new value, with the difference dropping into it. */
export function CountUp({ value, animate, className = '' }: { value: number; animate: boolean; className?: string }) {
  const [count, setCount] = useState<Count>({ value, from: value, progress: 1 })
  if (value !== count.value) {
    setCount({ value, from: animate ? between(count) : value, progress: animate ? 0 : 1 })
  }

  const counting = count.progress < 1
  useEffect(() => {
    if (!counting) return
    let start: number | undefined
    let frame = requestAnimationFrame(function step(now) {
      start ??= now
      const progress = Math.min((now - start) / DURATION, 1)
      setCount((c) => ({ ...c, progress }))
      if (progress < 1) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [counting, count.value])

  const shown = between(count)
  return (
    <span className={`relative ${scoreColor(shown)} ${className}`}>
      {formatSigned(shown)}
      {counting && (
        <span
          key={count.value}
          aria-hidden="true"
          className={`react-fly pointer-events-none absolute left-full top-0 ml-1 text-xl ${scoreColor(count.value - count.from)}`}
        >
          {formatSigned(count.value - count.from)}
        </span>
      )}
    </span>
  )
}
