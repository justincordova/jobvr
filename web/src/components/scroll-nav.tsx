import { ArrowDown, ArrowUp } from '@/components/icons'
import { type ReactNode, useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import { useToastShowing } from './toast'

/** Only lists this many screens long get a button; a flick covers the rest. */
const MIN_SCREENS = 3

const still = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * One small button at a time: to the bottom while you're in the top half of a long page,
 * back to the top once you're past the middle.
 */
export function ScrollNav() {
  const [state, setState] = useState<'none' | 'down' | 'up'>('none')
  // Toasts share the bottom center; the Bottom pill waits until they're gone
  const toastShowing = useToastShowing()

  useEffect(() => {
    let frame = 0
    const measure = () => {
      frame = 0
      const extra = document.documentElement.scrollHeight - window.innerHeight
      const next =
        extra < MIN_SCREENS * window.innerHeight
          ? 'none'
          : window.scrollY > extra / 2
            ? 'up'
            : 'down'
      setState(next)
    }
    const onChange = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', onChange, { passive: true })
    window.addEventListener('resize', onChange)
    // Lists that grow or shrink (filters, Show more) change the page's length
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onChange)
    observer?.observe(document.body)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', onChange)
      window.removeEventListener('resize', onChange)
      observer?.disconnect()
    }
  }, [])

  const go = (to: 'top' | 'bottom') =>
    window.scrollTo({
      top: to === 'top' ? 0 : document.documentElement.scrollHeight,
      behavior: still() ? 'auto' : 'smooth',
    })

  return (
    <>
      <Jump edge="top" show={state === 'up'} onClick={() => go('top')} label="Back to top">
        <ArrowUp aria-hidden className="size-4" />
      </Jump>
      <Jump
        edge="bottom"
        show={state === 'down' && !toastShowing}
        onClick={() => go('bottom')}
        label="Jump to bottom"
      >
        <ArrowDown aria-hidden className="size-4" />
      </Jump>
    </>
  )
}

/** In the page's right margin on wide screens, clear of the content; in the corner on phones. */
function Jump({
  edge,
  show,
  onClick,
  label,
  children,
}: {
  edge: 'top' | 'bottom'
  show: boolean
  onClick: () => void
  label: string
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      inert={!show}
      aria-label={label}
      title={label}
      className={cn(
        'card fixed right-[max(0.75rem,env(safe-area-inset-right))] bottom-[calc(0.75rem+var(--dock))] z-30 grid size-10 place-items-center rounded-full text-dim transition-[opacity,translate,bottom,color] duration-300 ease-(--ease-out) in-data-savebar:bottom-[calc(5.5rem+var(--dock))] hover:text-fg active:scale-95 lg:right-1 lg:size-8',
        // Phones flick to the end; the button would only cover rows
        edge === 'bottom' && 'max-lg:hidden',
        show
          ? 'translate-y-0 opacity-100'
          : cn(
              'pointer-events-none opacity-0',
              edge === 'top' ? '-translate-y-3' : 'translate-y-3',
            ),
      )}
    >
      {children}
    </button>
  )
}
