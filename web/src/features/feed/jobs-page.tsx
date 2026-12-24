import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useNavigate, useSearch } from '@tanstack/react-router'
import {
  Bookmark,
  CloudOff,
  EyeOff,
  Keyboard,
  LoaderCircle,
  Send,
  type Icon,
  Briefcase,
  Plus,
} from '@/components/icons'
import { useCallback, useEffect, useState } from 'react'
import type { Tone } from '@/components/icon-tile'
import { EmptyState, ErrorState, PageHeader, Skeleton } from '@/components/page'
import { Button } from '@/components/ui/button'
import { api, queryKeys, unwrap } from '@/lib/api'
import { cn } from '@/lib/cn'
import type { Job } from '@/lib/types'
import { AddJobDialog } from './add-job-dialog'
import { FEED_GRID } from './columns'
import { FilterBar } from './filter-bar'
import { HideAllDialog } from './hide-all-dialog'
import { JobDetailsDialog } from './job-details'
import { JobRow } from './job-row'
import {
  activeFilterCount,
  CLEARED_FILTERS,
  countsAsVisit,
  DEFAULT_AGE,
  type FeedSearch,
  recallSearch,
  rememberSearch,
  searchFor,
  toJobQuery,
  type View,
} from './search'
import { SwipeHint } from './swipe-hint'
import { ShortcutsDialog } from './shortcuts-dialog'
import { useFeedKeys } from './use-feed-keys'
import { useJobActions } from './use-job-actions'
import { useVisit } from './use-visit'
import { isSessionNew } from './visit-session'

const EMPTY_COPY: Record<View, { title: string; body: string; icon: Icon; tone: Tone }> = {
  feed: {
    icon: Briefcase,
    tone: 'info',
    title: 'No open jobs',
    body: 'No matching roles right now. New ones land here within one poll.',
  },
  saved: {
    icon: Bookmark,
    tone: 'warn',
    title: 'Nothing saved',
    body: 'Save roles from Home or Jobs to come back to them.',
  },
  applied: {
    icon: Send,
    tone: 'go',
    title: 'Nothing marked applied',
    body: 'Hit Applied on a role once you’ve applied and it moves here, latest first.',
  },
  hidden: {
    icon: EyeOff,
    tone: 'neutral',
    title: 'Nothing hidden',
    body: 'Hidden roles stay out of Home, Jobs and pushes.',
  },
}

const TITLES: Record<View, string> = {
  feed: 'Jobs',
  saved: 'Saved',
  applied: 'Applied',
  hidden: 'Hidden',
}

function SkeletonRows() {
  return (
    <ul aria-hidden className="card mt-4">
      {Array.from({ length: 8 }, (_, i) => (
        <li
          key={i}
          className="flex items-center gap-3 border-line px-4 py-3 not-last:border-b"
          style={{ opacity: 1 - i * 0.11 }}
        >
          <Skeleton className="size-9 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3.5 w-2/5" />
          </div>
          <Skeleton className="h-4 w-7" />
        </li>
      ))}
    </ul>
  )
}

const PAGE_SIZE = 500

export function JobsPage() {
  const search = useSearch({ from: '/jobs' })
  // Each list starts fresh: its own scroll, selection and paging
  return <JobList key={search.view ?? 'feed'} search={search} />
}

function JobList({ search }: { search: FeedSearch }) {
  const navigate = useNavigate()
  const [helpOpen, setHelpOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const [hidingAll, setHidingAll] = useState(false)
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const baseQuery = toJobQuery(search)
  const view = search.view ?? 'feed'
  // The route opens a bare list with these again (router.tsx)
  const searchId = JSON.stringify(search)
  useEffect(() => rememberSearch(view, JSON.parse(searchId) as FeedSearch), [view, searchId])
  // "Show more" raises the page size; any other change of query starts over
  const queryId = JSON.stringify(baseQuery)
  const [paging, setPaging] = useState({ queryId, limit: PAGE_SIZE })
  const limit = paging.queryId === queryId ? paging.limit : PAGE_SIZE
  const query = limit > PAGE_SIZE ? { ...baseQuery, limit: String(limit) } : baseQuery

  const jobs = useQuery({
    queryKey: queryKeys.jobs(query),
    queryFn: () => unwrap(api.api.jobs.$get({ query })),
    // No timer: the app shell refetches job lists when a poll finishes.
    // Keep the current list on screen while a new filter loads
    placeholderData: keepPreviousData,
  })
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.api.settings.$get()),
  })
  const { setState, act } = useJobActions()
  const { jobs: newJobs } = useVisit(jobs, countsAsVisit(search))

  // The row handlers are stable, so the memoized rows re-render only when their own props change
  const sources = settings.data?.sources
  const sourceLabel = useCallback(
    (id: string) => sources?.find((s) => s.id === id)?.label ?? id,
    [sources],
  )
  const openDetails = useCallback((job: Job) => setDetailsId(job.id), [])
  // Filter and search tweaks replace the entry; a view switch is a place you can go Back from
  const update = (next: Partial<FeedSearch>) => {
    const to = searchFor(view, { ...search, ...next })
    // First, so clearing every filter isn't taken for a bare link and undone (router.tsx)
    rememberSearch(view, to)
    return navigate({ to: '/jobs', search: to, replace: true })
  }
  // Each view opens with its own last filters (see `recallSearch`)
  const goView = (next: View) => navigate({ to: '/jobs', search: recallSearch(next) })

  const list = (jobs.data?.jobs ?? []).filter((j) =>
    // Optimistic state changes remove rows that no longer belong to this view
    view === 'feed' ? j.state === 'new' || j.state === 'saved' : j.state === view,
  )
  const keys = useFeedKeys({
    list,
    onState: act,
    onView: (v) => v !== view && goView(v),
    onHelp: () => setHelpOpen(true),
    onDetails: openDetails,
  })
  // From the full response, so the panel stays open if the job leaves this view
  const detailsJob =
    [...(jobs.data?.jobs ?? []), ...newJobs].find((j) => j.id === detailsId) ?? null
  const empty = EMPTY_COPY[view]
  const filtered = activeFilterCount(search) > 0 || Boolean(search.q)
  // Rows just acted on leave the list before the refetch lowers `total`
  const total = (jobs.data?.total ?? 0) - ((jobs.data?.jobs.length ?? 0) - list.length)
  const narrowAge = (search.age ?? DEFAULT_AGE) !== 'all'
  const hideable = view === 'feed' ? list.filter((j) => j.state === 'new') : []
  const refreshing = jobs.isFetching && !jobs.isPending

  return (
    <section>
      <PageHeader
        title={TITLES[view]}
        meta={
          jobs.data && (
            <span className="inline-flex items-center gap-1.5 text-sm text-faint">
              {total}
              <span className="sr-only">{total === 1 ? 'job' : 'jobs'}</span>
              <LoaderCircle
                aria-hidden
                className={cn(
                  'size-3 animate-spin transition-opacity duration-300',
                  refreshing ? 'opacity-100' : 'opacity-0',
                )}
              />
              {/* The list on screen is the last one loaded: say so, rather than look current */}
              <span role="status">
                {jobs.isError && !refreshing && (
                  <button
                    type="button"
                    onClick={() => jobs.refetch()}
                    className="rounded px-1 text-stop underline-offset-2 hover:underline"
                  >
                    Couldn’t refresh · Retry
                  </button>
                )}
              </span>
            </span>
          )
        }
        actions={
          <>
            <button
              type="button"
              onClick={() => setHelpOpen(true)}
              className="hidden items-center gap-1.5 rounded-md px-2 py-1 text-xs text-faint transition-colors hover:bg-raised hover:text-fg pointer-fine:inline-flex"
            >
              <Keyboard className="size-3.5" />
              Shortcuts
              <kbd className="rounded-sm border border-line-strong px-1 font-mono text-[0.65rem]">
                ?
              </kbd>
            </button>
            {hideable.length > 0 && (
              <Button
                variant="ghost"
                // The rows on screen belong to the last filter until the new list loads
                disabled={jobs.isPlaceholderData}
                onClick={() => setHidingAll(true)}
              >
                <EyeOff /> Hide all
              </Button>
            )}
            {view === 'applied' && (
              <Button variant="primary" onClick={() => setAdding(true)}>
                <Plus /> Add job
              </Button>
            )}
          </>
        }
      />
      <HideAllDialog
        jobs={hideable}
        filtered={filtered || narrowAge}
        open={hidingAll}
        onOpenChange={setHidingAll}
      />
      <AddJobDialog open={adding} onOpenChange={setAdding} />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
      {(settings.data?.sourceOutages.length ?? 0) > 0 && (
        <p
          role="status"
          className="mb-4 flex animate-fade-in items-start gap-2 rounded-lg bg-warn/12 px-3 py-2.5 text-sm text-fg"
        >
          <CloudOff className="mt-0.5 size-4 shrink-0 text-warn" />
          <span>
            {settings.data?.sourceOutages.map((o) => o.label).join(' and ')} look
            {settings.data?.sourceOutages.length === 1 ? 's' : ''} down, so jobs from those boards
            aren’t updating. jobvr retries every poll.
          </span>
        </p>
      )}
      <JobDetailsDialog
        job={detailsJob}
        sourceLabel={sourceLabel}
        onOpenChange={(open) => !open && setDetailsId(null)}
        onState={act}
      />

      <FilterBar search={search} onChange={update} total={jobs.data && total} />
      {view === 'feed' && list.length > 0 && <SwipeHint />}

      {jobs.isPending ? (
        <SkeletonRows />
      ) : jobs.isError && !jobs.data ? (
        <ErrorState error={jobs.error} onRetry={() => jobs.refetch()} retrying={jobs.isFetching} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={empty.icon}
          tone={empty.tone}
          title={filtered || narrowAge ? 'No matches' : empty.title}
          body={
            filtered
              ? search.q
                ? `Nothing matches “${search.q}” here. Check the spelling or pick more tiers.`
                : 'Nothing in these tiers. Pick more to see more.'
              : narrowAge
                ? 'Nothing posted in this window. Try a wider age range.'
                : empty.body
          }
          action={
            (filtered || narrowAge || view !== 'feed') && (
              <>
                {filtered && (
                  <Button size="sm" onClick={() => update({ ...CLEARED_FILTERS, q: undefined })}>
                    {search.q ? 'Clear search and tiers' : 'Clear tiers'}
                  </Button>
                )}
                {narrowAge && (
                  <Button size="sm" variant="ghost" onClick={() => update({ age: 'all' })}>
                    Show all ages
                  </Button>
                )}
                {view !== 'feed' && !filtered && (
                  <Button size="sm" variant="ghost" onClick={() => goView('feed')}>
                    Back to Jobs
                  </Button>
                )}
              </>
            )
          }
        />
      ) : (
        <ul
          className={cn(
            'card @container mt-4 animate-fade-in overflow-hidden transition-opacity duration-200',
            jobs.isPlaceholderData && 'opacity-60',
          )}
        >
          <li
            aria-hidden
            className={cn(
              FEED_GRID,
              'hidden border-b border-line px-4 py-2 text-xs font-medium text-faint @5xl:grid',
            )}
          >
            <span className="col-span-2">Role</span>
            <span>Location</span>
            <span>Pay and fit</span>
            <span className="text-center">Tier</span>
            <span className="text-right">Age</span>
            <span />
          </li>
          {list.map((job) => (
            <JobRow
              key={job.id}
              job={job}
              highlighted={isSessionNew(job.id, job.isNew)}
              busy={setState.isPending && setState.variables?.id === job.id}
              selected={keys.selected === job.id}
              onFocusRow={keys.focusRow}
              onDetails={openDetails}
              onState={act}
            />
          ))}
        </ul>
      )}
      {jobs.data && total > list.length && (
        <div className="mt-4 flex items-center justify-center gap-3 text-sm text-faint">
          <span>
            {list.length} of {total}
          </span>
          <Button
            size="sm"
            variant="ghost"
            pending={jobs.isPlaceholderData}
            onClick={() => setPaging({ queryId, limit: limit + PAGE_SIZE })}
          >
            Show {Math.min(PAGE_SIZE, total - list.length)} more
          </Button>
        </div>
      )}
    </section>
  )
}
