import { Link } from '@tanstack/react-router'
import { X } from '@/components/icons'
import { Skeleton } from '@/components/page'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { JobRow } from '@/features/feed/job-row'
import { rememberSearch } from '@/features/feed/search'
import { TierMenu } from '@/features/feed/tier-menu'
import { isSessionNew } from '@/features/feed/visit-session'
import { type Job, type TierFilter } from '@/lib/types'
import { type HomeFilters, type HomeSort, jobsSearch } from './home-list'
import { ASIDE_LINK } from './section'

const SORTS: { id: HomeSort; label: string }[] = [
  { id: 'best', label: 'Best' },
  { id: 'newest', label: 'Newest' },
  { id: 'tier', label: 'Tier' },
]

/** The jobs to apply to next, narrowed by tier and put in order without leaving Home. */
export function TopJobs({
  jobs,
  total,
  counts,
  filters,
  onFilters,
  onlyNew,
  onAll,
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
  counts: Partial<Record<TierFilter, number>>
  filters: HomeFilters
  onFilters: (next: HomeFilters) => void
  onlyNew: boolean
  /** Goes back from only the new ones to every job. */
  onAll: () => void
  busyId: string | undefined
  selected: string | null
  onFocusRow: (id: string) => void
  onState: (job: Job, state: Job['state']) => void
  onDetails: (job: Job) => void
}) {
  const all = !onlyNew && filters.tiers.length === 0
  const clear = () => {
    onAll()
    onFilters({ ...filters, tiers: [] })
  }
  return (
    <section
      aria-label="Top jobs"
      className="card @container flex min-w-0 flex-col overflow-hidden"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line p-4">
        <h2 className="text-base font-semibold tracking-[-0.02em]">Top jobs</h2>
        <div className="flex w-full flex-wrap items-center gap-2 @2xl:w-auto">
          <TierMenu
            selected={filters.tiers}
            onChange={(next) => onFilters({ ...filters, tiers: next ?? [] })}
            fallback="all tiers"
            counts={counts}
          />
          <Segmented
            label="Sort"
            value={filters.sort}
            options={SORTS}
            onChange={(sort) => onFilters({ ...filters, sort })}
          />
          {/* Turned on from the New card above; here only to say so and turn it off */}
          {onlyNew && (
            <button
              type="button"
              aria-label="Stop showing only new jobs"
              onClick={onAll}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-accent bg-accent/18 px-3 text-sm font-medium whitespace-nowrap text-accent-text transition-colors pointer-coarse:h-11"
            >
              Only new
              <X className="size-3.5" />
            </button>
          )}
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
        <div className="mt-auto flex items-center justify-between gap-4 border-t border-line px-4 py-3 text-sm text-faint">
          <span>
            {jobs.length} of {total}
          </span>
          <Link
            to="/jobs"
            search={jobsSearch(filters)}
            // These filters, not the ones last used there
            onClick={() => rememberSearch('feed', jobsSearch(filters))}
            className={ASIDE_LINK}
          >
            View all jobs
          </Link>
        </div>
      )}
    </section>
  )
}
