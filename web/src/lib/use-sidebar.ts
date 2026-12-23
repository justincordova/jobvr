import { useCallback, useEffect, useState } from 'react'

const KEY = 'jobvr.sidebar'

function load(): boolean {
  try {
    return localStorage.getItem(KEY) === 'mini'
  } catch {
    return false
  }
}

/** On <html>, where the stylesheet reads it to set --side for everything beside the sidebar. */
const apply = (mini: boolean) => {
  if (mini) document.documentElement.dataset.sidebar = 'mini'
  else delete document.documentElement.dataset.sidebar
}
// Before the first paint, so a collapsed sidebar doesn't open and shut on every load
apply(load())

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  Boolean(target.closest('input, textarea, select, [contenteditable], [role="dialog"]'))

/** Whether the sidebar is down to its icons; kept in this browser. `[` toggles it. */
export function useSidebar() {
  const [mini, setMini] = useState(load)
  const toggle = useCallback(() => setMini((m) => !m), [])
  useEffect(() => {
    apply(mini)
    try {
      localStorage.setItem(KEY, mini ? 'mini' : 'full')
    } catch {
      // Private mode: it still holds until the page is closed
    }
  }, [mini])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey || e.repeat || typing(e.target))
        return
      e.preventDefault()
      toggle()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggle])
  return { mini, toggle }
}
