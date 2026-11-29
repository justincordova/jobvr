import { useCallback, useSyncExternalStore } from 'react'

/**
 * Whether a media query matches, kept live. Where matchMedia is missing (tests,
 * old browsers) it reports `fallback`.
 */
export function useMedia(query: string, fallback: boolean) {
  // Stable per query: a new function each render would resubscribe every row, every render
  const subscribe = useCallback(
    (notify: () => void) => {
      const list = window.matchMedia?.(query)
      list?.addEventListener('change', notify)
      return () => list?.removeEventListener('change', notify)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia?.(query).matches ?? fallback,
    () => fallback,
  )
}

/** Tailwind's `sm`: from here rows have room for their own columns. */
export const useWide = () => useMedia('(min-width: 40rem)', true)
