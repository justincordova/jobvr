import { memo } from 'react'
import { CompanyMark } from '@/components/company-mark'
import { Bookmark, Eye, EyeOff } from '@/components/icons'
import { Badge, TierBadge } from '@/components/ui/badge'
import { cn } from '@/lib/cn'
import { relative, salaryRange, shortAge } from '@/lib/format'
import { vtName } from '@/lib/motion'
import type { Job } from '@/lib/types'
import { useWide } from '@/lib/use-media'
import { FEED_GRID } from './columns'
import { JobActions } from './job-actions'
import { ageColor, isFresh, placeSummary, yearsAsked } from './job-text'
import { JobTitle } from './job-title'
import { SwipeRow } from './swipe-row'

// The handlers take the job, so the list can pass the same ones to every (memoized) row
interface JobRowProps {
  job: Job
  highlighted: boolean
  onState: (job: Job, state: Job['state']) => void
  busy: boolean
  /** The keyboard selection (j/k). */
  selected?: boolean
  onFocusRow?: (id: string) => void
  /** Opens the detail panel. */
  onDetails?: (job: Job) => void
}

/** What the row's own element takes; the rest goes to its layout. */
type OuterProps = 'selected' | 'onFocusRow'

function Age({ job }: { job: Job }) {
  return (
    <time
      dateTime={job.effectiveAt}
      title={`Posted ${new Date(job.effectiveAt).toLocaleString()}`}
      className={cn(
        'shrink-0 justify-self-end',
        isFresh(job)
          ? 'rounded-full bg-go px-1.5 py-1 text-xs leading-none font-semibold text-ground'
          : cn('text-sm', ageColor(job.effectiveAt)),
      )}
    >
      {shortAge(job.effectiveAt)}
    </time>
  )
}

/** Marks the whole row, so today's jobs stand out while scrolling. */
const FRESH_ROW = 'bg-go/7 shadow-[inset_3px_0_0_var(--color-go)]'

const NewBadge = () => (
  <span className="shrink-0 rounded-full bg-accent px-1.5 py-[0.1875rem] text-[0.6875rem] leading-none font-semibold text-accent-ink">
    New
  </span>
)

/** Pay, what it asks for, and where it stands. */
function Facts({ job }: { job: Job }) {
  const salary = salaryRange(job.salaryMinUsd, job.salaryMaxUsd)
  const years = yearsAsked(job)
  return (
    <>
      {salary && <span className="text-sm text-fg">{salary}</span>}
      {job.entryLevel && (
        <Badge tone="go" title="The title says it’s entry level, or a new-grad list has it">
          Entry level
        </Badge>
      )}
      {years > 0 && (
        <Badge title={`The description asks for ${years}+ years of experience`}>{years}+ yrs</Badge>
      )}
      {job.state === 'saved' && <Badge tone="accent">Saved</Badge>}
      {job.closedAt !== null && <Badge tone="stop">Closed</Badge>}
      {job.duplicateIds.length > 0 && (
        <span
          className="text-xs text-faint"
          title="The company posted this role more than once; Save, Hide, and Applied apply to every copy"
        >
          {job.duplicateIds.length + 1} postings
        </span>
      )}
      {job.state === 'applied' && (
        <span
          className="text-xs font-medium text-go"
          title={job.appliedAt ? new Date(job.appliedAt).toLocaleString() : undefined}
        >
          Applied{job.appliedAt && ` ${relative(job.appliedAt)}`}
        </span>
      )}
    </>
  )
}

function WideRow({ job, highlighted, onState, busy, onDetails }: Omit<JobRowProps, OuterProps>) {
  const allPlaces = job.locations.join(' · ')
  return (
    <div className={cn(FEED_GRID, 'px-4 py-2.5', isFresh(job) && FRESH_ROW)}>
      <CompanyMark name={job.companyName} />
      {/* Two lines where there's little room; each block is its own column where there's more */}
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-dim @5xl:contents">
        <div className="contents min-w-0 @5xl:block">
          <div className="flex w-full min-w-0 items-center gap-2">
            <JobTitle job={job} />
            {highlighted && <NewBadge />}
          </div>
          <p className="max-w-full truncate">
            {job.companyName}
            <span className="@5xl:hidden" title={allPlaces}>
              <span aria-hidden className="mx-1.5 text-faint">
                ·
              </span>
              {placeSummary(job, 1)}
            </span>
          </p>
        </div>
        <span className="hidden min-w-0 truncate @5xl:block" title={allPlaces}>
          {placeSummary(job, 2)}
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 empty:hidden @5xl:empty:flex">
          <Facts job={job} />
        </div>
      </div>
      <TierBadge tier={job.tier} className="size-6" />
      <Age job={job} />
      <JobActions
        job={job}
        busy={busy}
        onState={onState}
        onDetails={onDetails}
        className="justify-end"
      />
    </div>
  )
}

function PhoneRow({ job, highlighted, onState, busy, onDetails }: Omit<JobRowProps, OuterProps>) {
  const { state } = job
  // Applied is a record; taking a job out of it belongs in the details, not under a stray swipe
  const swipes = state !== 'applied' && !busy
  return (
    <SwipeRow
      right={
        swipes
          ? {
              label: state === 'saved' ? 'Unsave' : 'Save',
              icon: state === 'saved' ? <Bookmark weight="fill" /> : <Bookmark />,
              className: 'bg-accent text-accent-ink',
              leaves: false,
              run: () => onState(job, state === 'saved' ? 'new' : 'saved'),
            }
          : undefined
      }
      left={
        swipes
          ? {
              label: state === 'hidden' ? 'Unhide' : 'Hide',
              icon: state === 'hidden' ? <Eye /> : <EyeOff />,
              className: 'bg-line text-fg',
              leaves: true,
              run: () => onState(job, state === 'hidden' ? 'new' : 'hidden'),
            }
          : undefined
      }
    >
      <div
        className={cn(
          'relative grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 px-4 py-3.5 transition-colors active:bg-raised/60',
          isFresh(job) && FRESH_ROW,
        )}
      >
        <CompanyMark name={job.companyName} className="size-10 text-base" />
        <div className="min-w-0 text-sm text-dim">
          <JobTitle job={job} onDetails={onDetails} />
          <p className="mt-0.5 truncate">
            {job.companyName}
            <span aria-hidden className="mx-1.5 text-faint">
              ·
            </span>
            {placeSummary(job, 1)}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden">
            {highlighted && <NewBadge />}
            <Facts job={job} />
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Age job={job} />
          <TierBadge tier={job.tier} />
        </div>
      </div>
    </SwipeRow>
  )
}

// Memoized: moving the j/k selection re-renders only the two rows it changes
export const JobRow = memo(function JobRow({ selected = false, onFocusRow, ...row }: JobRowProps) {
  const { job } = row
  const wide = useWide()
  return (
    <li
      data-job-id={job.id}
      aria-current={selected || undefined}
      onFocus={onFocusRow && (() => onFocusRow(job.id))}
      style={{ viewTransitionName: vtName('job', job.id) }}
      className={cn(
        'group relative scroll-mt-20 scroll-mb-[calc(var(--dock)+4rem)] border-line not-last:border-b',
        wide && 'transition-colors duration-100 hover:bg-ground',
        selected && 'bg-ground ring-1 ring-accent/60 ring-inset',
      )}
    >
      {wide ? <WideRow {...row} /> : <PhoneRow {...row} />}
    </li>
  )
})
