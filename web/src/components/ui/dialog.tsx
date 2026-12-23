import { X } from '@/components/icons'
import { Dialog as DialogPrimitive } from 'radix-ui'
import { type ComponentProps, type PointerEvent, type ReactNode, useRef } from 'react'
import { cn } from '@/lib/cn'
import { currentShift, releaseDirection, trackVelocity } from '@/lib/gesture'

export const Dialog = DialogPrimitive.Root

/** Dragging the top of a bottom sheet down closes it; `close` runs its normal way out. */
function useSheetDrag(close: () => void) {
  const sheet = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; from: number; velocity: ReturnType<typeof trackVelocity> }>(
    null,
  )
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const el = sheet.current
    // From `sm` it's a centered card, and a mouse has the Close button
    if (!el || e.pointerType !== 'touch' || !e.isPrimary || window.innerWidth >= 640) return
    if ((e.target as Element).closest('button, a')) return
    const { y } = currentShift(el)
    el.style.transition = 'none'
    el.style.transform = `translateY(${y}px)`
    drag.current = { id: e.pointerId, from: e.clientY - y, velocity: trackVelocity() }
    drag.current.velocity.add(e.clientY, e.timeStamp)
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId || !sheet.current) return
    d.velocity.add(e.clientY, e.timeStamp)
    sheet.current.style.transform = `translateY(${Math.max(0, e.clientY - d.from)}px)`
  }
  const end = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current
    const el = sheet.current
    if (!d || d.id !== e.pointerId || !el) return
    drag.current = null
    const offset = Math.max(0, e.clientY - d.from)
    const out =
      e.type === 'pointerup' &&
      releaseDirection(offset, d.velocity.read(e.timeStamp), el.offsetHeight * 0.35) === 1
    // The closing animation carries on from where the finger left it
    if (out) return close()
    el.style.transition = 'transform 260ms var(--ease-out)'
    el.style.transform = ''
  }
  return {
    sheet,
    handlers: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end },
  }
}

/** Bottom sheet on phones, centered card from `sm` up. The title and footer stay put as it scrolls. */
export function DialogContent({
  className,
  title,
  description,
  footer,
  children,
  ...props
}: ComponentProps<typeof DialogPrimitive.Content> & {
  title: string
  description?: ReactNode
  footer?: ReactNode
}) {
  const closeButton = useRef<HTMLButtonElement>(null)
  const { sheet, handlers } = useSheetDrag(() => closeButton.current?.click())
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=closed]:animate-fade-out data-[state=open]:animate-fade-in" />
      <DialogPrimitive.Content
        ref={sheet}
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-line bg-panel shadow-2xl shadow-black/30 focus:outline-none data-[state=closed]:animate-sheet-out data-[state=open]:animate-sheet-in',
          'sm:inset-x-auto sm:top-1/2 sm:bottom-auto sm:left-1/2 sm:w-full sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-xl sm:border-b sm:data-[state=closed]:animate-pop-out sm:data-[state=open]:animate-pop-in',
          className,
        )}
        {...props}
      >
        <div className="shrink-0 px-5 pt-2.5 pb-3 max-sm:touch-none sm:pt-5" {...handlers}>
          <div
            aria-hidden
            className="mx-auto mb-3.5 h-1 w-9 rounded-full bg-line-strong sm:hidden"
          />
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <DialogPrimitive.Title className="text-lg leading-snug font-semibold tracking-[-0.01em]">
                {title}
              </DialogPrimitive.Title>
              {description ? (
                <DialogPrimitive.Description asChild>
                  <div className="mt-1 text-sm text-dim">{description}</div>
                </DialogPrimitive.Description>
              ) : (
                <DialogPrimitive.Description className="sr-only">
                  {title}
                </DialogPrimitive.Description>
              )}
            </div>
            <DialogPrimitive.Close
              ref={closeButton}
              className="relative -m-1 rounded-md p-1.5 text-dim transition-colors after:absolute after:-inset-1.5 hover:bg-raised hover:text-fg pointer-coarse:-m-2 pointer-coarse:p-2.5"
              aria-label="Close"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
        </div>
        <div
          className={cn(
            'min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-1',
            footer ? 'pb-4' : 'pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5',
          )}
        >
          {children}
        </div>
        {footer && (
          <div className="shrink-0 border-t border-line px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3">
            {footer}
          </div>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}
