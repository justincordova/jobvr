import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { IconTile, type Tone } from '@/components/icon-tile'
import { Bookmark, Briefcase, type Icon, Send, Sparkle } from '@/components/icons'
import { Skeleton } from '@/components/page'
import { cn } from '@/lib/cn'
import { relative } from '@/lib/format'
import { TIER_DOT } from '@/lib/tier-style'
import type { Job } from '@/lib/types'
import { rememberSearch } from '@/features/feed/search'
import type { AppliedStats } from './applied-stats'
import { tierCounts } from './home-list'

// On phones a slim tinted tile, an icon and number over a label; a full card from sm
const CARD =
  'flex min-w-0 flex-col items-center gap-1.5 rounded-lg py-3 transition-[border-color,transform] duration-150 active:scale-[0.97] sm:card sm:min-h-32 sm:items-stretch sm:gap-0 sm:p-4 sm:text-left sm:active:scale-[0.985]'

type StatTone = 'accent' | 'info' | 'warn' | 'go'

const TINT: Record<StatTone, string> = {
  accent: 'max-sm:bg-accent/12',
  info: 'max-sm:bg-[#36a3ee]/14',
  warn: 'max-sm:bg-[#f0a530]/16',
  go: 'max-sm:bg-[#10a36f]/13',
}

const GLYPH: Record<StatTone, string> = {
  accent: 'text-accent-text',
  info: 'text-info',
  warn: 'text-warn',
  go: 'text-go',
}

function Head({ icon, tone, label }: { icon: Icon; tone: Tone; label: string }) {
  return (
    <span className="order-last flex items-center gap-2 text-xs text-dim sm:order-none sm:text-sm sm:font-medium">
      <IconTile icon={icon} tone={tone} className="size-7 max-sm:hidden" />
      {label}
    </span>
  )
}

function Value({
  icon: Glyph,
  tone,
  failed,
  children,
}: {
  icon: Icon
  tone: StatTone
  /** Nothing loaded and nothing on its way. */
  failed: boolean
  children: ReactNode
}) {
  return (
    <span className="flex items-center gap-1.5 text-lg leading-none font-semibold tracking-[-0.025em] sm:mt-auto sm:pt-3 sm:text-[1.75rem] sm:tracking-[-0.035em]">
      <Glyph aria-hidden weight="fill" className={cn('size-4 sm:hidden', GLYPH[tone])} />
      {children ?? (failed ? '–' : <Skeleton className="h-4.5 w-8 sm:h-7 sm:w-12" />)}
    </span>
  )
}

const note = 'mt-2 flex h-4 items-center text-xs text-faint max-sm:hidden'

/**
 * Where things stand, each card opening the list behind it: the whole list, not the
 * filters last used there, or it wouldn't match the number.
 */
export function Stats({
  newCount,
  onNew,
  open,
  openCount,
  feedFailed,
  savedCount,
  oldest,
  savedFailed,
  applied,
  appliedFailed,
}: {
  newCount: number | undefined
  /** Shows only the new ones in the list below. */
  onNew: () => void
  /** The loaded ones; `openCount` is all of them. */
  open: Job[] | undefined
  openCount: number | undefined
  feedFailed: boolean
  savedCount: number | undefined
  /** The saved one that has been open the longest. */
  oldest: Job | undefined
  savedFailed: boolean
  applied: AppliedStats | undefined
  appliedFailed: boolean
}) {
  const tiers = tierCounts(open ?? [])
  const week = applied?.weeks.at(-1) ?? []
  const busiest = Math.max(1, ...week.map((d) => d.count))
  return (
    <div className="grid grid-cols-4 gap-2 sm:gap-3 lg:gap-4">
      <button
        type="button"
        onClick={onNew}
        disabled={!newCount}
        className={cn(
          CARD,
          TINT.accent,
          'sm:enabled:hover:border-line-strong disabled:active:scale-100 sm:disabled:active:scale-100',
        )}
      >
        <Head icon={Sparkle} tone="accent" label="New" />
        <Value icon={Sparkle} tone="accent" failed={feedFailed}>
          {newCount}
        </Value>
        <span className={note}>
          {newCount === 0
            ? 'You’re all caught up'
            : (newCount || !feedFailed) && 'since your last visit'}
        </span>
      </button>

      <Link
        to="/jobs"
        onClick={() => rememberSearch('feed', {})}
        className={cn(CARD, TINT.info, 'sm:hover:border-line-strong')}
      >
        <Head icon={Briefcase} tone="info" label="Open jobs" />
        <Value icon={Briefcase} tone="info" failed={feedFailed}>
          {openCount}
        </Value>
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

      <Link
        to="/jobs"
        search={{ view: 'saved' }}
        onClick={() => rememberSearch('saved', {})}
        className={cn(CARD, TINT.warn, 'sm:hover:border-line-strong')}
      >
        <Head icon={Bookmark} tone="warn" label="Saved" />
        <Value icon={Bookmark} tone="warn" failed={savedFailed}>
          {savedCount}
        </Value>
        <span className={note}>
          <span className="truncate">
            {oldest
              ? `Oldest posted ${relative(oldest.effectiveAt)}`
              : savedCount === 0
                ? 'None waiting'
                : savedCount && 'None still open'}
          </span>
        </span>
      </Link>

      <Link
        to="/jobs"
        search={{ view: 'applied' }}
        onClick={() => rememberSearch('applied', {})}
        className={cn(CARD, TINT.go, 'sm:hover:border-line-strong')}
      >
        <Head icon={Send} tone="go" label="Applied" />
        <span className="flex items-end justify-between gap-3 sm:mt-auto">
          {/* The strip has no room to say "this week", so it counts them all */}
          <Value icon={Send} tone="go" failed={appliedFailed}>
            {applied && (
              <>
                <span className="sm:hidden">{applied.total}</span>
                <span className="max-sm:hidden">{applied.thisWeek}</span>
              </>
            )}
          </Value>
          {/* The days of this week, Monday first */}
          <span aria-hidden className="flex h-8 items-end gap-[3px] max-sm:hidden">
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
