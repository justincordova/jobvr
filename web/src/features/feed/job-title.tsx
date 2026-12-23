import { cn } from '@/lib/cn'
import { safeHref } from '@/lib/format'
import type { Job } from '@/lib/types'
import { useWide } from '@/lib/use-media'
import { noteOpened } from './apply-prompt'

/**
 * The part of a row that opens it. With a mouse it's the posting itself; on a phone it's
 * the details sheet, and the whole row is the target.
 */
export function JobTitle({
  job,
  onDetails,
  className,
}: {
  job: Job
  onDetails?: (job: Job) => void
  className?: string
}) {
  const wide = useWide()
  const href = safeHref(job.url)
  const base = cn(
    'max-w-full min-w-0 rounded-sm text-[0.9375rem] leading-snug font-medium tracking-[-0.01em] text-fg',
    job.closedAt !== null && 'text-dim line-through decoration-faint',
    className,
  )
  if (!wide && onDetails) {
    return (
      <button
        type="button"
        data-row-title
        onClick={() => onDetails(job)}
        className={cn(
          base,
          'text-left outline-none select-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent',
        )}
      >
        <span className="line-clamp-2">{job.title}</span>
      </button>
    )
  }
  if (!href) {
    return (
      // No usable link: still focusable, so Tab and j/k can land on the row
      <span data-row-title tabIndex={0} className={cn(base, 'inline-flex')}>
        <span className="truncate">{job.title}</span>
      </span>
    )
  }
  return (
    <a
      href={href}
      data-row-title
      target="_blank"
      rel="noreferrer"
      onClick={() => noteOpened(job.id)}
      // Middle click only; a right click opens the context menu, not the posting
      onAuxClick={(e) => e.button === 1 && noteOpened(job.id)}
      className={cn(
        base,
        'inline-flex decoration-accent underline-offset-4 visited:text-dim hover:underline',
      )}
    >
      <span className="truncate">{job.title}</span>
    </a>
  )
}
