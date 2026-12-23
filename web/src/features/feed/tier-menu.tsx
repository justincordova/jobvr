import { ChevronDown, Layers, X } from '@/components/icons'
import { TierBadge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/cn'
import { TIER_FILTERS, type TierFilter } from '@/lib/types'

/** The pick with one tier switched, in tier order; none picked is no filter. */
const toggled = (selected: TierFilter[], tier: TierFilter) => {
  const next = TIER_FILTERS.filter((t) => selected.includes(t) !== (t === tier))
  return next.length ? next : undefined
}

/** The tiers in one menu, which stays open while you pick; the button shows the picked ones. */
export function TierMenu({
  selected = [],
  onChange,
  fallback,
  counts,
  className,
}: {
  selected: TierFilter[] | undefined
  onChange: (next: TierFilter[] | undefined) => void
  /** What none picked shows, e.g. "all tiers". */
  fallback: string
  /** How many jobs each tier has, where the page knows. */
  counts?: Partial<Record<TierFilter, number>>
  className?: string
}) {
  const active = selected.length > 0
  const all = selected.length === TIER_FILTERS.length
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Tiers: ${all ? 'all' : active ? selected.join(', ') : fallback}`}
          className={cn(
            'inline-flex h-9 items-center gap-2 rounded-md border px-3 text-sm font-medium whitespace-nowrap transition-colors hover:border-line-strong data-[state=open]:border-line-strong pointer-coarse:h-11',
            active
              ? 'border-accent bg-accent/18 text-accent-text hover:border-accent data-[state=open]:border-accent'
              : 'border-line bg-panel text-dim hover:text-fg',
            className,
          )}
        >
          <Layers className="size-4" weight={active ? 'fill' : 'regular'} />
          {active && !all ? (
            <span className="flex gap-1">
              {selected.map((t) => (
                // The badges are see-through: their own ground keeps them off the button's tint
                <span key={t} className="grid rounded-sm bg-panel">
                  <TierBadge tier={t} />
                </span>
              ))}
            </span>
          ) : all ? (
            'All tiers'
          ) : (
            'Tiers'
          )}
          <ChevronDown className="ml-auto size-3.5 opacity-70" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-52">
        <DropdownMenuLabel>Show tiers</DropdownMenuLabel>
        <DropdownMenuCheckboxItem
          checked={all}
          onCheckedChange={() => onChange(all ? undefined : [...TIER_FILTERS])}
          className="font-medium"
        >
          Select all
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        {TIER_FILTERS.map((t) => (
          <DropdownMenuCheckboxItem
            key={t}
            checked={selected.includes(t)}
            onCheckedChange={() => onChange(toggled(selected, t))}
          >
            <TierBadge tier={t} aria-hidden />
            {t === 'Unlisted' ? t : `${t} tier`}
            {counts && (
              <span className="ml-auto pl-4 text-xs text-faint tabular-nums">{counts[t] ?? 0}</span>
            )}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={!active}
          onSelect={() => onChange(undefined)}
          className="text-dim"
        >
          <X /> Clear: show {fallback}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
