import { type PointerEvent, type ReactNode, useEffect, useRef } from 'react'
import { cn } from '@/lib/cn'
import { currentShift, releaseDirection, rubberBand, trackVelocity } from '@/lib/gesture'

export interface SwipeAction {
  label: string
  icon: ReactNode
  /** The color behind the row as it slides away. */
  className: string
  /** The row leaves the list, so it carries on off the screen instead of sliding back. */
  leaves: boolean
  run: () => void
}

/** Moving this far picks an axis: across is a swipe, down is the page scrolling. */
const SLOP = 8
/** The system's own Back swipe starts at the edge of the screen. */
const EDGE = 20
const threshold = (width: number) => Math.min(120, width * 0.32)

interface Drag {
  id: number
  startX: number
  startY: number
  /** Where the row already was: it can be caught on its way back. */
  from: number
  swiping: boolean
  velocity: ReturnType<typeof trackVelocity>
}

/** Mail-style: drag right or left to act on a row. Touch only; the details sheet has the same actions. */
export function SwipeRow({
  right,
  left,
  className,
  children,
}: {
  right?: SwipeAction
  left?: SwipeAction
  className?: string
  children: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const front = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag | null>(null)
  const swiped = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  // The action of a row on its way out. Leaving the page meanwhile doesn't call it off
  const leaving = useRef<(() => void) | null>(null)
  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      leaving.current?.()
      leaving.current = null
    },
    [],
  )

  // Straight to the DOM: a render per move would drop frames in a long list
  const move = (x: number) => {
    if (!front.current || !root.current) return
    front.current.style.transform = x === 0 ? '' : `translateX(${x}px)`
    root.current.dataset.side = x > 0 ? 'right' : x < 0 ? 'left' : ''
    root.current.toggleAttribute('data-armed', Math.abs(x) >= threshold(root.current.offsetWidth))
  }

  const settle = (x: number, ms: number) => {
    if (!front.current) return
    front.current.style.transition = `transform ${ms}ms var(--ease-out)`
    front.current.style.transform = x === 0 ? '' : `translateX(${x}px)`
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    swiped.current = false
    if (e.pointerType !== 'touch' || !e.isPrimary || (!right && !left) || !front.current) return
    if (e.clientX < EDGE || e.clientX > window.innerWidth - EDGE) return
    const from = currentShift(front.current).x
    drag.current = {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      from,
      swiping: false,
      velocity: trackVelocity(),
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.swiping) {
      if (Math.hypot(dx, dy) < SLOP) return
      if (Math.abs(dx) < Math.abs(dy) * 1.2) {
        drag.current = null
        return
      }
      d.swiping = true
      // From here, so the row doesn't jump by the slop
      d.startX = e.clientX
      swiped.current = true
      window.clearTimeout(timer.current)
      leaving.current = null
      if (front.current) front.current.style.transition = 'none'
      e.currentTarget.setPointerCapture(e.pointerId)
    }
    d.velocity.add(e.clientX, e.timeStamp)
    const x = d.from + e.clientX - d.startX
    move((x > 0 && !right) || (x < 0 && !left) ? rubberBand(x) : x)
  }

  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    if (!d.swiping || !root.current) return
    const width = root.current.offsetWidth
    const velocity = d.velocity.read(e.timeStamp)
    const x = d.from + e.clientX - d.startX
    const dir = e.type === 'pointerup' ? releaseDirection(x, velocity, threshold(width)) : 0
    const action = dir > 0 ? right : dir < 0 ? left : undefined
    if (!action) return settle(0, 240)
    if (!action.leaves) {
      settle(0, 280)
      action.run()
      return
    }
    // Carries on at the speed it was let go
    const ms = Math.min(220, Math.max(90, (width - Math.abs(x)) / Math.max(1, Math.abs(velocity))))
    settle(dir * width, ms)
    leaving.current = action.run
    timer.current = window.setTimeout(() => {
      leaving.current = null
      action.run()
      // Still here (the change failed, or was undone): put the row back
      timer.current = window.setTimeout(() => settle(0, 0), 600)
    }, ms)
  }

  return (
    <div
      ref={root}
      className={cn('group/swipe relative touch-pan-y overflow-hidden', className)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      // Letting go of a swipe isn't a tap on the row
      onClickCapture={(e) => {
        if (!swiped.current) return
        swiped.current = false
        e.preventDefault()
        e.stopPropagation()
      }}
    >
      {right && <Behind side="right" action={right} />}
      {left && <Behind side="left" action={left} />}
      <div ref={front} className="relative bg-panel">
        {children}
      </div>
    </div>
  )
}

function Behind({ side, action }: { side: 'right' | 'left'; action: SwipeAction }) {
  return (
    <div
      aria-hidden
      className={cn(
        'absolute inset-0 flex items-center px-5 text-sm font-semibold opacity-0',
        side === 'right'
          ? 'justify-start group-data-[side=right]/swipe:opacity-100'
          : 'justify-end group-data-[side=left]/swipe:opacity-100',
        action.className,
      )}
    >
      {/* Grows as it crosses the point where letting go acts */}
      <span
        className={cn(
          'flex scale-90 items-center gap-2 opacity-60 transition-[scale,opacity] duration-150 group-data-armed/swipe:scale-100 group-data-armed/swipe:opacity-100 [&_svg]:size-5',
          side === 'right' ? 'origin-left' : 'origin-right flex-row-reverse',
        )}
      >
        {action.icon}
        {action.label}
      </span>
    </div>
  )
}
