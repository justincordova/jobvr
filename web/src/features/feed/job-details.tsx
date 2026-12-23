import { useQuery } from '@tanstack/react-query'
import { Bookmark, Check, ExternalLink, Eye, EyeOff, Undo2 } from '@/components/icons'
import { useState } from 'react'
import { TierBadge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { api, unwrap } from '@/lib/api'
import { cn } from '@/lib/cn'
import { relative, safeHref, salaryRange } from '@/lib/format'
import type { Job } from '@/lib/types'
import { noteOpened } from './apply-prompt'
import { placeSummary } from './job-text'

const TOPIC_LABEL = {
  experience: 'Experience',
  degree: 'Degree',
  visa: 'Visa',
  workplace: 'Where',
  pay: 'Pay',
} as const

const detailsKey = (id: string) => ['job-details', id] as const

/**
 * The posting without leaving the list: what it asks for first (years,
 * degree, visa, where, pay), then the full text. Opened with the row's
 * Details button, "d", or a tap on a phone.
 */
export function JobDetailsDialog({
  job: current,
  sourceLabel,
  onOpenChange,
  onState,
}: {
  job: Job | null
  sourceLabel: (id: string) => string
  onOpenChange: (open: boolean) => void
  onState: (job: Job, state: Job['state']) => void
}) {
  // The last job stays rendered while the dialog animates shut
  const [last, setLast] = useState(current)
  if (current && current !== last) setLast(current)
  const job = current ?? last
  const details = useQuery({
    queryKey: detailsKey(job?.id ?? ''),
    queryFn: () => unwrap(api.api.jobs[':id'].details.$get({ param: { id: job?.id ?? '' } })),
    enabled: current !== null,
    staleTime: 10 * 60_000,
  })
  if (!job) return null
  const href = safeHref(job.url)
  const pay = salaryRange(job.salaryMinUsd, job.salaryMaxUsd)
  const act = (state: Job['state']) => {
    onState(job, state)
    onOpenChange(false)
  }
  const data = details.data

  return (
    <Dialog open={current !== null} onOpenChange={onOpenChange}>
      <DialogContent
        // Back to the row it was opened from, so j / k carry on from there; if an action
        // took it out of the list, to the row selected in its place
        onCloseAutoFocus={(e) => {
          const row =
            document.querySelector<HTMLElement>(
              `[data-job-id="${CSS.escape(job.id)}"] [data-row-title]`,
            ) ?? document.querySelector<HTMLElement>('li[aria-current] [data-row-title]')
          if (row) {
            e.preventDefault()
            row.focus({ preventScroll: true })
          }
        }}
        title={job.title}
        description={
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-fg">{job.companyName}</span>
            {job.tier !== 'Unlisted' && <TierBadge tier={job.tier} />}
            <span>{placeSummary(job, 3)}</span>
          </span>
        }
        className="sm:max-w-2xl"
        footer={
          // On phones the two that matter sit side by side under the thumb
          <div className="flex flex-wrap items-center gap-2 max-sm:grid max-sm:grid-cols-2">
            {href && (
              <Button variant="primary" asChild>
                <a
                  href={href}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => noteOpened(job.id)}
                  onAuxClick={(e) => e.button === 1 && noteOpened(job.id)}
                >
                  <ExternalLink /> Open posting
                </a>
              </Button>
            )}
            {job.state === 'applied' ? (
              <Button onClick={() => act('new')}>
                <Undo2 /> Not applied
              </Button>
            ) : (
              <>
                <Button onClick={() => act('applied')}>
                  <Check /> Applied
                </Button>
                {/* The same choices as the row */}
                {job.state === 'saved' ? (
                  <Button variant="ghost" onClick={() => act('new')} className="sm:ml-auto">
                    <Bookmark weight="fill" className="text-accent-text" /> Unsave
                  </Button>
                ) : (
                  job.state !== 'hidden' && (
                    <Button variant="ghost" onClick={() => act('saved')} className="sm:ml-auto">
                      <Bookmark /> Save
                    </Button>
                  )
                )}
                {job.state === 'hidden' ? (
                  <Button variant="ghost" onClick={() => act('new')} className="sm:ml-auto">
                    <Eye /> Unhide
                  </Button>
                ) : (
                  <Button variant="ghost" onClick={() => act('hidden')}>
                    <EyeOff /> Hide
                  </Button>
                )}
              </>
            )}
          </div>
        }
      >
        <dl className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-sm text-dim">
          <div>
            <dt className="sr-only">Posted</dt>
            <dd>Posted {relative(job.effectiveAt)}</dd>
          </div>
          {pay && (
            <div>
              <dt className="sr-only">Pay</dt>
              <dd className="font-medium text-fg">{pay}</dd>
            </div>
          )}
          <div>
            <dt className="sr-only">Sources</dt>
            <dd>{job.sources.map((s) => sourceLabel(s.source)).join(' · ')}</dd>
          </div>
        </dl>
        {data?.tierReason && job.tier !== 'Unlisted' && (
          <p className="-mt-2 mb-4 text-xs leading-relaxed text-dim">
            <span className="font-medium text-fg">Why {job.tier}:</span> {data.tierReason}
          </p>
        )}

        <section aria-labelledby="key-lines" className="rounded-lg bg-ground p-4">
          <h3 id="key-lines" className="mb-2.5 text-sm font-semibold">
            Before you apply
          </h3>
          {details.isPending ? (
            <div className="space-y-2" aria-hidden>
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-4 animate-pulse rounded bg-raised"
                  style={{ width: `${88 - i * 14}%` }}
                />
              ))}
            </div>
          ) : details.isError ? (
            <p className="text-sm text-stop">
              Couldn’t load the description: {details.error.message}
            </p>
          ) : data?.keyLines.length ? (
            <ul className="space-y-2">
              {data.keyLines.map((l, i) => (
                <li key={l.text} className="grid grid-cols-[5.5rem_1fr] gap-3 text-sm leading-snug">
                  <span
                    className={cn('text-dim', data.keyLines[i - 1]?.topic === l.topic && 'sr-only')}
                  >
                    {TOPIC_LABEL[l.topic]}
                  </span>
                  <span className="col-start-2 text-fg">{l.text}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-dim">
              {data?.description
                ? 'Nothing about years, degree, visa, location or pay stood out. Skim the full text below.'
                : 'No description here yet (some lists don’t carry one). Open the posting to read it.'}
            </p>
          )}
        </section>

        {data?.description && (
          <details className="group mt-3">
            <summary className="cursor-pointer rounded-md py-1.5 text-sm text-dim transition-colors select-none hover:text-fg">
              Full description
              {data.source && <span className="text-faint"> · {sourceLabel(data.source)}</span>}
            </summary>
            <div className="mt-2 text-sm leading-relaxed whitespace-pre-line text-dim">
              {data.description}
            </div>
          </details>
        )}
      </DialogContent>
    </Dialog>
  )
}
