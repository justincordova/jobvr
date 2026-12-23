import { Link } from '@tanstack/react-router'
import { Skeleton } from '@/components/page'
import { Button } from '@/components/ui/button'
import { TierBadge } from '@/components/ui/badge'
import { Segmented } from '@/components/ui/segmented'
import { JobRow } from '@/features/feed/job-row'
import { isSessionNew } from '@/features/feed/visit-session'
import { cn } from '@/lib/cn'
import { type Job, TIER_FILTERS, type TierFilter } from '@/lib/types'
import { type HomeFilters, type HomeSort, jobsSearch, type tierCounts } from './home-list'
import { ASIDE_LINK } from './section'

const SORTS: { id: HomeSort; label: string }[] = [
  { id: 'best', label: 'Best' },
  { id: 'newest', label: 'Newest' },
  { id: 'tier', label: 'Tier' },
]

function Chip({
  on,
  label,
  onClick,
  children,
}: {
  on: boolean
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 pointer-coarse:h-10 pointer-coarse:px-3',
        on
          ? 'border-accent/50 bg-accent-soft text-accent-text'
          : 'border-line text-dim hover:border-line-strong hover:text-fg',
      )}
    >
      {children}
    </button>
  )
}

/** The jobs to apply to next, narrowed by tier and put in order without leaving Home. */
export function TopJobs({
  jobs,
  total,
  tiers,
  filters,
  onFilters,
  newCount,
  onlyNew,
  onOnlyNew,
  busyId,
  selected,
  onFocusRow,
  onState,
  onDetails,
}: {
  /** Undefined while the first load is under way. */
  jobs: Job[] | undefined
  /** How many match; the list shows the first few. */
  total: number
  tiers: ReturnType<typeof tierCounts>
  filters: HomeFilters
  onFilters: (next: HomeFilters) => void
  newCount: number
  onlyNew: boolean
  onOnlyNew: (on: boolean) => void
  busyId: string | undefined
  selected: string | null
  onFocusRow: (id: string) => void
  onState: (job: Job, state: Job['state']) => void
  onDetails: (job: Job) => void
}) {
  const toggle = (t: TierFilter) =>
    onFilters({
      ...filters,
      tiers: TIER_FILTERS.filter((x) =>
        x === t ? !filters.tiers.includes(t) : filters.tiers.includes(x),
      ),
    })
  const all = !onlyNew && filters.tiers.length === 0
  const clear = () => {
    onOnlyNew(false)
    onFilters({ ...filters, tiers: [] })
  }
  return (
    <section aria-label="Top jobs" className="card @container min-w-0 overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line p-4">
        <h2 className="text-base font-semibold tracking-[-0.02em]">Top jobs</h2>
        <Segmented
          label="Sort"
          value={filters.sort}
          options={SORTS}
          onChange={(sort) => onFilters({ ...filters, sort })}
          className="ml-auto"
        />
        {/* Scrolls sideways when it doesn't fit, out to the card's edges */}
        <div
          role="group"
          aria-label="Tiers"
          className="-mx-4 flex w-[calc(100%+2rem)] gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]"
        >
          <Chip on={all} label="All tiers" onClick={clear}>
            All
          </Chip>
          {newCount > 0 && (
            <Chip
              on={onlyNew}
              label={`New since your last visit, ${newCount}`}
              onClick={() => onOnlyNew(!onlyNew)}
            >
              New <span className="text-xs font-normal">{newCount}</span>
            </Chip>
          )}
          {tiers.map(({ tier, count }) => (
            <Chip
              key={tier}
              on={filters.tiers.includes(tier)}
              label={`${tier} tier, ${count}`}
              onClick={() => toggle(tier)}
            >
              <TierBadge tier={tier} title={undefined} className="-ml-1" />
              <span className="text-xs font-normal">{count}</span>
            </Chip>
          ))}
        </div>
      </div>
      {!jobs ? (
        <ul aria-hidden>
          {Array.from({ length: 8 }, (_, i) => (
            <li key={i} className="flex items-center gap-3 border-line px-4 py-3 not-last:border-b">
              <Skeleton className="size-9 shrink-0 rounded-lg" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-1/2" />
                <Skeleton className="h-3.5 w-1/3" />
              </div>
            </li>
          ))}
        </ul>
      ) : jobs.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="font-semibold">{all ? 'You’re all caught up' : 'Nothing matches'}</p>
          <p className="mx-auto mt-1 max-w-[42ch] text-sm text-dim">
            {all
              ? 'No open job is left to apply to. New ones show up here within one poll.'
              : 'No open job fits these filters right now.'}
          </p>
          {!all && (
            <Button size="sm" className="mt-4" onClick={clear}>
              Show all tiers
            </Button>
          )}
        </div>
      ) : (
        <ul>
          {jobs.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              highlighted={isSessionNew(job.id, job.isNew)}
              busy={busyId === job.id}
              selected={selected === job.id}
              onFocusRow={onFocusRow}
              onState={onState}
              onDetails={onDetails}
            />
          ))}
        </ul>
      )}
      {jobs && jobs.length > 0 && (
        <div className="flex items-center justify-between gap-4 border-t border-line px-4 py-3 text-sm text-faint">
          <span>
            {jobs.length} of {total}
          </span>
          <Link to="/jobs" search={jobsSearch(filters)} className={ASIDE_LINK}>
            View all jobs
          </Link>
        </div>
      )}
    </section>
  )
}
