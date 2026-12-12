import { useEffect, useState } from 'react'

/** Height of an on-screen keyboard, which covers fixed elements at the bottom on iPads and iPhones. */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0)
  useEffect(() => {
    const view = window.visualViewport
    if (!view) return
    const measure = () => {
      const hidden = window.innerHeight - view.height - view.offsetTop
      // Small differences are browser bars, and a zoomed-in page is not a keyboard.
      setInset(view.scale === 1 && hidden > 120 ? Math.round(hidden) : 0)
    }
    view.addEventListener('resize', measure)
    view.addEventListener('scroll', measure)
    return () => {
      view.removeEventListener('resize', measure)
      view.removeEventListener('scroll', measure)
    }
  }, [])
  return inset
}
