import type { ReactNode } from 'react'
import type { Icon } from '@/components/icons'
import { cn } from '@/lib/cn'
import { IconTile, type Tone } from '@/components/icon-tile'

/** A card on Home: an icon and heading, an aside at the far end, the content. */
export function Section({
  title,
  icon,
  tone,
  aside,
  className,
  children,
}: {
  title: string
  icon: Icon
  tone: Tone
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <section aria-label={title} className={cn('card flex min-w-0 flex-col p-4', className)}>
      <div className="mb-3 flex min-h-9 items-center gap-2.5">
        <IconTile icon={icon} tone={tone} className="size-7" />
        <h2 className="text-[0.9375rem] whitespace-nowrap font-semibold tracking-[-0.015em]">
          {title}
        </h2>
        {aside && <div className="ml-auto text-sm text-dim">{aside}</div>}
      </div>
      {children}
    </section>
  )
}

/** A quiet link in a card's corner, with a thumb-sized target. */
export const ASIDE_LINK =
  'relative rounded-sm text-sm font-medium text-accent-text underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-3 hover:underline'
