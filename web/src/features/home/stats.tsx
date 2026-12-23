import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { IconTile, type Tone } from '@/components/icon-tile'
import { Bookmark, Briefcase, type Icon, Send, Sparkle } from '@/components/icons'
import { Skeleton } from '@/components/page'
import { cn } from '@/lib/cn'
import { relative } from '@/lib/format'
import { TIER_DOT } from '@/lib/tier-style'
import type { Job } from '@/lib/types'
import type { AppliedStats } from './applied-stats'
import { tierCounts } from './home-list'

const CARD =
  'card group/stat flex min-h-32 min-w-0 flex-col p-4 text-left transition-[border-color,transform] duration-150 active:scale-[0.985]'

function Head({ icon, tone, label }: { icon: Icon; tone: Tone; label: string }) {
  return (
    <span className="flex items-center gap-2 text-sm font-medium text-dim">
      <IconTile icon={icon} tone={tone} className="size-7" />
      {label}
    </span>
  )
}

function Value({ children }: { children: ReactNode }) {
  return (
    <span className="mt-auto pt-3 text-[1.75rem] leading-none font-semibold tracking-[-0.035em]">
      {children ?? <Skeleton className="h-7 w-12" />}
    </span>
  )
}

const note = 'mt-2 flex h-4 items-center text-xs text-faint'

/** Where things stand, each card opening the list behind it. */
export function Stats({
  newCount,
  onNew,
  open,
  saved,
  savedFailed,
  applied,
}: {
  newCount: number | undefined
  /** Shows only the new ones in the list below. */
  onNew: () => void
  open: Job[] | undefined
  saved: Job[] | undefined
  savedFailed: boolean
  applied: AppliedStats | undefined
}) {
  const tiers = tierCounts(open ?? [])
  const oldest = saved?.[0]
  const week = applied?.weeks.at(-1) ?? []
  const busiest = Math.max(1, ...week.map((d) => d.count))
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      <button
        type="button"
        onClick={onNew}
        disabled={!newCount}
        className={cn(
          CARD,
          'relative overflow-hidden border-transparent bg-brand bg-origin-border text-white disabled:active:scale-100',
        )}
      >
        <span className="flex items-center gap-2 text-sm font-medium">
          <span className="grid size-7 place-items-center rounded-md bg-white/20">
            <Sparkle aria-hidden weight="fill" className="size-[55%]" />
          </span>
          New
        </span>
        <Value>{newCount}</Value>
        <span className="mt-2 text-xs leading-4">
          {newCount === 0 ? 'You’re all caught up' : 'since your last visit'}
        </span>
      </button>

      <Link to="/jobs" className={cn(CARD, 'hover:border-line-strong')}>
        <Head icon={Briefcase} tone="info" label="Open jobs" />
        <Value>{open?.length}</Value>
        <span className={cn(note, 'gap-0.5')}>
          {tiers.map((t) => (
            <span
              key={t.tier}
              title={`${t.tier} tier: ${t.count}`}
              className={cn('h-1.5 min-w-1 rounded-full', TIER_DOT[t.tier])}
              style={{ flexGrow: t.count }}
            />
          ))}
        </span>
      </Link>

      <Link to="/jobs" search={{ view: 'saved' }} className={cn(CARD, 'hover:border-line-strong')}>
        <Head icon={Bookmark} tone="warn" label="Saved" />
        <Value>{savedFailed && !saved ? '–' : saved?.length}</Value>
        <span className={note}>
          <span className="truncate">
            {oldest ? `Oldest posted ${relative(oldest.effectiveAt)}` : saved && 'None waiting'}
          </span>
        </span>
      </Link>

      <Link
        to="/jobs"
        search={{ view: 'applied' }}
        className={cn(CARD, 'hover:border-line-strong')}
      >
        <Head icon={Send} tone="go" label="Applied" />
        <span className="mt-auto flex items-end justify-between gap-3 pt-3">
          <Value>{applied?.thisWeek}</Value>
          {/* The days of this week, Monday first */}
          <span aria-hidden className="flex h-8 items-end gap-[3px]">
            {week.map((d) => (
              <span
                key={d.date}
                className={cn(
                  'w-1.5 rounded-[2px]',
                  d.count > 0 ? 'bg-[#10a36f]' : 'bg-line-strong/60',
                )}
                style={{ height: d.count > 0 ? `${Math.max(25, (d.count / busiest) * 100)}%` : 4 }}
              />
            ))}
          </span>
        </span>
        <span className={note}>{applied && `this week, ${applied.lastWeek} last`}</span>
      </Link>
    </div>
  )
}
