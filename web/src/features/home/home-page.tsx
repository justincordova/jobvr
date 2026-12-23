import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo, useState } from 'react'
import { Bookmark, Send } from '@/components/icons'
import { ErrorState, PageHeader } from '@/components/page'
import { JobDetailsDialog } from '@/features/feed/job-details'
import { recallSearch, rememberSearch } from '@/features/feed/search'
import { ShortcutsDialog } from '@/features/feed/shortcuts-dialog'
import { focusSearch, useFeedKeys } from '@/features/feed/use-feed-keys'
import { useJobActions } from '@/features/feed/use-job-actions'
import { useVisit } from '@/features/feed/use-visit'
import { isSessionNew } from '@/features/feed/visit-session'
import { api, queryKeys, unwrap } from '@/lib/api'
import { shortAge } from '@/lib/format'
import type { Job } from '@/lib/types'
import { Activity } from './activity'
import {
  type HomeFilters,
  homeList,
  loadHomeFilters,
  saveHomeFilters,
  tierCounts,
} from './home-list'
import { JobLines } from './job-lines'
import { Postings } from './postings'
import { ASIDE_LINK, Section } from './section'
import { Stats } from './stats'
import { TopJobs } from './top-jobs'
import { useAppliedStats } from './use-applied-stats'

const SHOWN = 8
const SAVED = { view: 'saved' } as const

/** The dashboard: what's new, what to apply to next, and how it's going. */
export function HomePage() {
  const navigate = useNavigate()
  const [filters, setFilters] = useState(loadHomeFilters)
  const [onlyNew, setOnlyNew] = useState(false)
  const [detailsId, setDetailsId] = useState<string | null>(null)
  const [helpOpen, setHelpOpen] = useState(false)

  // The same request as Jobs without filters, so going there shows it at once
  const feed = useQuery({
    queryKey: queryKeys.jobs({}),
    queryFn: () => unwrap(api.api.jobs.$get({ query: {} })),
  })
  const saved = useQuery({
    queryKey: queryKeys.jobs(SAVED),
    queryFn: () => unwrap(api.api.jobs.$get({ query: SAVED })),
  })
  const settings = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.api.settings.$get()),
  })
  const { stats, recent, failed, today } = useAppliedStats()
  const { setState, act } = useJobActions()
  const { jobs: newJobs, count: newCount } = useVisit(
    { data: feed.data, isPlaceholderData: feed.isPlaceholderData, isFetching: feed.isFetching },
    true,
  )

  // Saved and never applied to, the longest-standing first: those close soonest
  const waiting = useMemo(
    () =>
      saved.data?.jobs
        .filter((j) => j.state === 'saved' && j.closedAt === null)
        .sort((a, b) => a.effectiveAt.localeCompare(b.effectiveAt)),
    [saved.data],
  )
  // What Jobs lists: a row just acted on stays in the cache until the refetch
  const open = useMemo(
    () => feed.data?.jobs.filter((j) => j.state === 'new' || j.state === 'saved'),
    [feed.data],
  )
  const openCount = feed.data && open && feed.data.total - (feed.data.jobs.length - open.length)
  // Best first like the rest. The API names only the first few new ones, but it marks them all
  const marked = open?.filter((j) => isSessionNew(j.id, j.isNew)) ?? []
  const fresh = [...marked, ...newJobs.filter((n) => !marked.some((j) => j.id === n.id))]
  const wholeFeed = feed.data && feed.data.jobs.length >= feed.data.total
  const freshCount = wholeFeed ? fresh.length : Math.max(newCount, fresh.length)
  // Dealing with the last new one leaves the list on everything
  const showNew = onlyNew && fresh.length > 0
  const from = showNew ? fresh : open?.filter((j) => j.state === 'new')
  const matching = from && homeList(from, filters)
  const list = matching?.slice(0, SHOWN)

  const changeFilters = (next: HomeFilters) => {
    setFilters(next)
    saveHomeFilters(next)
  }
  const sources = settings.data?.sources
  const sourceLabel = useCallback(
    (id: string) => sources?.find((s) => s.id === id)?.label ?? id,
    [sources],
  )
  const openDetails = useCallback((job: Job) => setDetailsId(job.id), [])
  const keys = useFeedKeys({
    list: list ?? [],
    onState: act,
    onView: (view) => void navigate({ to: '/jobs', search: recallSearch(view) }),
    onHelp: () => setHelpOpen(true),
    // The search box is on Jobs
    onSearch: () => void navigate({ to: '/jobs', search: recallSearch('feed') }).then(focusSearch),
    onDetails: openDetails,
  })
  // Two lists share the height that one gets
  const asideShown = waiting?.length && recent?.length ? 3 : 6
  const detailsJob =
    [...(feed.data?.jobs ?? []), ...(saved.data?.jobs ?? []), ...newJobs, ...(recent ?? [])].find(
      (j) => j.id === detailsId,
    ) ?? null

  return (
    <>
      <PageHeader
        title="Home"
        description={today.toLocaleDateString(undefined, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
        })}
      />
      <Stats
        newCount={feed.data && freshCount}
        onNew={() => {
          changeFilters({ ...filters, tiers: [] })
          setOnlyNew(true)
        }}
        open={open}
        openCount={openCount}
        feedFailed={feed.isError}
        savedCount={saved.data?.jobs.filter((j) => j.state === 'saved').length}
        oldest={waiting?.[0]}
        savedFailed={saved.isError}
        applied={stats}
        appliedFailed={failed}
      />
      {/* The same four columns as the cards above once they're wide enough, three for the list */}
      <div className="@container mt-3 lg:mt-4">
        <div className="grid gap-3 lg:gap-4 @min-[68rem]:grid-cols-4">
          <div className="grid min-w-0 @min-[68rem]:col-span-3">
            {feed.isError && !feed.data ? (
              <ErrorState
                className="mt-0"
                error={feed.error}
                onRetry={() => feed.refetch()}
                retrying={feed.isFetching}
              />
            ) : (
              <TopJobs
                jobs={list}
                total={matching?.length ?? 0}
                counts={Object.fromEntries(tierCounts(from ?? []).map((t) => [t.tier, t.count]))}
                filters={filters}
                onFilters={changeFilters}
                onlyNew={showNew}
                onAll={() => setOnlyNew(false)}
                busyId={setState.isPending ? setState.variables?.id : undefined}
                selected={keys.selected}
                onFocusRow={keys.focusRow}
                onState={act}
                onDetails={openDetails}
              />
            )}
          </div>
          <div className="grid min-w-0 gap-3 lg:gap-4 @2xl:grid-cols-2 @2xl:[&>:last-child:nth-child(odd)]:col-span-2 @min-[68rem]:flex @min-[68rem]:flex-col">
            <Postings />
            {waiting && waiting.length > 0 && (
              <Section
                title="Saved for later"
                icon={Bookmark}
                tone="warn"
                aside={
                  <Link
                    to="/jobs"
                    search={SAVED}
                    // All of them, not the filters last used there
                    onClick={() => rememberSearch('saved', {})}
                    className={ASIDE_LINK}
                  >
                    View all
                  </Link>
                }
              >
                <JobLines
                  jobs={waiting.slice(0, asideShown)}
                  when={(j) => ({
                    text: shortAge(j.effectiveAt),
                    label: `Posted ${new Date(j.effectiveAt).toLocaleString()}`,
                  })}
                  onDetails={openDetails}
                />
              </Section>
            )}
            {recent && recent.length > 0 && (
              <Section
                title="Recently applied"
                className="max-sm:-order-1"
                icon={Send}
                tone="go"
                aside={
                  <Link
                    to="/jobs"
                    search={{ view: 'applied' }}
                    onClick={() => rememberSearch('applied', {})}
                    className={ASIDE_LINK}
                  >
                    View all
                  </Link>
                }
              >
                <JobLines
                  jobs={recent.slice(0, asideShown)}
                  when={(j) => ({
                    text: j.appliedAt ? shortAge(j.appliedAt) : '',
                    label: j.appliedAt ? `Applied ${new Date(j.appliedAt).toLocaleString()}` : '',
                  })}
                  onDetails={openDetails}
                />
              </Section>
            )}
          </div>
        </div>
      </div>
      <Activity stats={stats} failed={failed} />
      <JobDetailsDialog
        job={detailsJob}
        sourceLabel={sourceLabel}
        onOpenChange={(isOpen) => !isOpen && setDetailsId(null)}
        onState={act}
      />
      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />
    </>
  )
}
