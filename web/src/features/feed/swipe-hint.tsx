import { useState } from 'react'
import { useWide } from '@/lib/use-media'

const KEY = 'jobvr.swipe-hint'

/** Swiping can't be seen, so phones are told about it once. */
export function SwipeHint() {
  const wide = useWide()
  const [seen, setSeen] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== null
    } catch {
      return true
    }
  })
  if (wide || seen) return null
  return (
    <p className="mt-3 flex items-center gap-3 rounded-lg bg-raised py-1 pr-1 pl-3.5 text-sm text-dim">
      <span className="flex-1">Swipe a job right to save it, left to hide it.</span>
      <button
        type="button"
        onClick={() => {
          setSeen(true)
          try {
            localStorage.setItem(KEY, '1')
          } catch {
            // Private mode: gone for this visit
          }
        }}
        className="h-11 shrink-0 rounded-md px-3 font-semibold text-fg active:bg-line"
      >
        Got it
      </button>
    </p>
  )
}
