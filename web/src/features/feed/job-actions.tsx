import { Bookmark, Check, Eye, EyeOff, Info, Undo2 } from '@/components/icons'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/cn'
import type { Job } from '@/lib/types'

/** An icon-only action; the label is its tooltip, and with the job its accessible name. */
function IconAction({
  label,
  job,
  className,
  onClick,
  disabled,
  children,
}: {
  label: string
  job: Job
  className?: string
  onClick: () => void
  disabled: boolean
  children: ReactNode
}) {
  // aria-disabled, not disabled: a disabled button drops keyboard focus to <body> mid-request
  return (
    <Button
      size="icon"
      variant="ghost"
      aria-label={`${label}: ${job.title} at ${job.companyName}`}
      aria-disabled={disabled || undefined}
      title={label}
      className={cn(className, 'aria-disabled:cursor-default aria-disabled:opacity-50')}
      onClick={() => !disabled && onClick()}
    >
      {children}
    </Button>
  )
}

/** Applied, Save, Hide and Details at the end of a row; quiet until the row is pointed at. */
export function JobActions({
  job,
  busy,
  onState,
  onDetails,
  className,
}: {
  job: Job
  busy: boolean
  onState: (job: Job, state: Job['state']) => void
  onDetails?: (job: Job) => void
  className?: string
}) {
  const action = (label: string, to: Job['state'], icon: ReactNode, tone?: string) => (
    <IconAction
      job={job}
      label={label}
      disabled={busy}
      onClick={() => onState(job, to)}
      className={tone}
    >
      {icon}
    </IconAction>
  )
  return (
    <div
      className={cn(
        'flex items-center [&>button]:not-hover:text-faint group-focus-within:[&>button]:not-hover:text-dim group-hover:[&>button]:not-hover:text-dim',
        className,
      )}
    >
      {job.state === 'applied' ? (
        action('Not applied', 'new', <Undo2 />)
      ) : (
        <>
          {action('Applied', 'applied', <Check />, 'hover:text-go')}
          {job.state === 'saved'
            ? action('Unsave', 'new', <Bookmark weight="fill" className="text-accent-text" />)
            : job.state !== 'hidden' &&
              action('Save', 'saved', <Bookmark />, 'hover:text-accent-text')}
          {job.state === 'hidden'
            ? action('Unhide', 'new', <Eye />)
            : action('Hide', 'hidden', <EyeOff />, 'hover:text-stop')}
        </>
      )}
      {onDetails && (
        <Button
          size="icon"
          variant="ghost"
          onClick={() => onDetails(job)}
          aria-label={`Details for ${job.title}`}
          title="Details (d)"
        >
          <Info />
        </Button>
      )}
    </div>
  )
}
