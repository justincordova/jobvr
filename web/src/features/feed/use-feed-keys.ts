import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { toast } from '@/components/toast'
import { safeHref } from '@/lib/format'
import type { Job } from '@/lib/types'
import { noteOpened } from './apply-prompt'
import { SEARCH_INPUT_ID } from './filter-bar'
import type { View } from './search'
import { JOB_UNDO_SCOPE } from './use-job-actions'

export const SHORTCUTS: { keys: string[]; label: string }[] = [
  { keys: ['j', '↓'], label: 'Next role' },
  { keys: ['k', '↑'], label: 'Previous role' },
  { keys: ['o', 'Enter'], label: 'Open the posting' },
  { keys: ['d'], label: 'Details: what it asks for, full description' },
  { keys: ['a'], label: 'Mark applied' },
  { keys: ['s'], label: 'Save or unsave' },
  { keys: ['h'], label: 'Hide or unhide' },
  { keys: ['u'], label: 'Undo the last action' },
  { keys: ['1', '2', '3', '4'], label: 'Jobs, Saved, Applied, Hidden' },
  { keys: ['Esc'], label: 'Clear the selection' },
  { keys: ['/'], label: 'Search' },
  { keys: ['?'], label: 'Show these shortcuts' },
]

const VIEW_KEYS: Record<string, View> = { '1': 'feed', '2': 'saved', '3': 'applied', '4': 'hidden' }

/** Puts the cursor in the search box of the list on screen. */
export const focusSearch = () => document.getElementById(SEARCH_INPUT_ID)?.focus()

// The row's title: a link, or a focusable span when the posting has no usable link
const rowLink = (id: string) =>
  document.querySelector<HTMLElement>(`[data-job-id="${CSS.escape(id)}"] [data-row-title]`)

/** The focused control a key would act on natively (a button, a radio, a link). */
const controlOf = (target: EventTarget | null) =>
  target instanceof Element
    ? target.closest(
        'a, button, summary, [role="radio"], [role="switch"], [role="tab"], [role^="menuitem"]',
      )
    : null

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement &&
  Boolean(
    target.closest(
      'input, textarea, select, [contenteditable], [role="dialog"], [role="menu"], [role="listbox"]',
    ),
  )

/**
 * Gmail-style triage on the feed. The selected row follows keyboard focus (Tab
 * into a row selects it too), and after a row leaves the list the one that
 * slid into its place is selected, so a, s, h can be pressed down the list.
 */
export function useFeedKeys({
  list,
  onState,
  onView,
  onHelp,
  onDetails = () => {},
  onSearch = focusSearch,
}: {
  list: Job[]
  onState: (job: Job, state: Job['state']) => void
  onView: (view: View) => void
  onHelp: () => void
  onDetails?: (job: Job) => void
  onSearch?: () => void
}) {
  // The id picked, and where it was: if it leaves the list, its successor is selected
  const [picked, setPicked] = useState<{ id: string; index: number } | null>(null)
  const found = picked ? list.findIndex((j) => j.id === picked.id) : -1
  const index = !picked
    ? -1
    : found >= 0
      ? found
      : list.length > 0
        ? Math.min(picked.index, list.length - 1)
        : -1
  const current = index >= 0 ? (list[index]?.id ?? null) : null

  // Keep keyboard focus on the selection when the focused row disappears
  useEffect(() => {
    if (current && document.activeElement === document.body) {
      rowLink(current)?.focus({ preventScroll: true })
    }
  }, [current])

  const latest = useRef({ list, index, onState, onView, onHelp, onDetails, onSearch })
  useLayoutEffect(() => {
    latest.current = { list, index, onState, onView, onHelp, onDetails, onSearch }
  })

  useEffect(() => {
    const select = (i: number) => {
      const { list } = latest.current
      const at = Math.max(0, Math.min(i, list.length - 1))
      const job = list[at]
      if (!job) return
      setPicked({ id: job.id, index: at })
      const link = rowLink(job.id)
      link?.focus({ preventScroll: true })
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      link?.closest('li')?.scrollIntoView({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return
      const { list, index, onState, onView, onHelp, onDetails, onSearch } = latest.current
      const job = index >= 0 ? list[index] : undefined
      // Caps Lock shouldn't turn the shortcuts off ('?' and '/' have no case)
      const key = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const control = controlOf(e.target)
      // Arrows belong to a focused radio group or menu; on a row's title they move the selection
      const arrowsFree = !control || control.matches('[data-row-title]')
      let handled = true
      if (key === 'j' || (key === 'ArrowDown' && arrowsFree)) select(index + 1)
      else if (key === 'k' || (key === 'ArrowUp' && arrowsFree)) select(index < 0 ? 0 : index - 1)
      else if (key === '?') onHelp()
      else if (key === '/') onSearch()
      else if (key in VIEW_KEYS) onView(VIEW_KEYS[key] as View)
      // Held down, these would fire a burst of changes
      else if (e.repeat && ['a', 's', 'h', 'u'].includes(key)) handled = false
      else if (key === 'u') handled = toast.undoLatest(JOB_UNDO_SCOPE)
      else if (key === 'Escape' && job) {
        setPicked(null)
        ;(document.activeElement as HTMLElement | null)?.blur()
      } else if (job && (key === 'o' || (key === 'Enter' && !control))) {
        // Enter on a focused control does what that control does (a title link opens itself)
        const href = safeHref(job.url)
        if (href) {
          noteOpened(job.id)
          window.open(href, '_blank', 'noopener,noreferrer')
        }
      } else if (job && key === 'd') onDetails(job)
      else if (job && key === 'a') onState(job, job.state === 'applied' ? 'new' : 'applied')
      else if (job && key === 's') onState(job, job.state === 'saved' ? 'new' : 'saved')
      else if (job && key === 'h') onState(job, job.state === 'hidden' ? 'new' : 'hidden')
      else handled = false
      if (handled) e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  /** Rows call this when focus enters them (Tab or click). */
  // Stable, so memoized rows don't re-render when the selection moves
  const focusRow = useCallback((id: string) => {
    const { list, index } = latest.current
    const i = list.findIndex((j) => j.id === id)
    if (i >= 0 && id !== list[index]?.id) setPicked({ id, index: i })
  }, [])
  return { selected: current, focusRow }
}
