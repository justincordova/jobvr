import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { TIER_BADGE } from '@/lib/tier-style'
import type { TierFilter } from '@/lib/types'

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-sm px-1.5 py-[0.1875rem] text-xs leading-none font-medium whitespace-nowrap',
  {
    variants: {
      tone: {
        neutral: 'bg-raised text-dim',
        accent: 'bg-accent-soft text-accent-text',
        warn: 'bg-warn/12 text-warn',
        go: 'bg-go/12 text-go',
        stop: 'bg-stop/12 text-stop',
        info: 'bg-info/12 text-info',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
)

export function Badge({
  className,
  tone,
  ...props
}: ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...props} />
}

/** A company's tier: a letter on its own colour. */
export function TierBadge({
  tier,
  className,
  ...props
}: ComponentProps<'span'> & { tier: TierFilter }) {
  const rated = tier !== 'Unlisted'
  return (
    <span
      title={rated ? `${tier} tier` : 'Company not rated'}
      className={cn(
        'inline-grid size-5 shrink-0 place-items-center rounded-sm text-xs leading-none font-semibold',
        TIER_BADGE[tier],
        className,
      )}
      {...props}
    >
      {rated ? tier : <span aria-label="Not rated">–</span>}
    </span>
  )
}
