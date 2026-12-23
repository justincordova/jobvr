import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { CloudOff } from '@/components/icons'
import { api, queryKeys, unwrap } from '@/lib/api'
import { cn } from '@/lib/cn'
import { relative } from '@/lib/format'
import { pollLate, pollStatus } from '@/lib/poll-status'
import { useOnline } from '@/lib/use-online'

/** When the job boards were last checked, or what's wrong; opens the logs. */
export function PollStatusLink({
  className,
  mini = false,
}: {
  className?: string
  mini?: boolean
}) {
  const online = useOnline()
  const { data, dataUpdatedAt } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.api.settings.$get()),
    // Every few seconds while a poll runs, so "polling" turns into "polled" when it's done
    refetchInterval: (q) => (q.state.data && pollStatus(q.state.data).polling ? 3_000 : 60_000),
  })
  // In the sidebar: a fixed width, so the text fades without rewrapping as it folds
  const label = cn(
    'min-w-0 transition-opacity duration-150 lg:w-[9.75rem] lg:shrink-0',
    mini && 'opacity-0',
  )
  if (!online) {
    return (
      <span
        role="status"
        title="No connection: showing what was last loaded. Changes need a connection."
        className={cn('flex items-center gap-2 px-2.5 py-1.5 text-xs text-warn', className)}
      >
        <CloudOff className="size-3.5 shrink-0 lg:mx-0.5" />
        <span className={label}>Offline, saved data</span>
      </span>
    )
  }
  if (!data) return null
  const { polling, finishedAt } = pollStatus(data)
  const healthy = !pollLate(data, dataUpdatedAt)
  const down = data.sourceOutages.map((o) => o.label)
  return (
    <Link
      to="/logs"
      title={
        (polling
          ? 'Polling now. Open the logs to follow along'
          : finishedAt
            ? `Last poll finished ${new Date(finishedAt).toLocaleString()}. Open the logs`
            : 'No poll has run yet') + (down.length ? `. ${down.join(', ')} looks down` : '')
      }
      className={cn(
        'flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs text-faint transition-colors duration-150 hover:bg-raised hover:text-fg pointer-coarse:min-h-11',
        className,
      )}
    >
      <span
        aria-hidden
        className={cn(
          'size-2 shrink-0 rounded-full lg:mx-[5px]',
          polling
            ? 'animate-pulse bg-accent'
            : !healthy
              ? 'bg-stop'
              : down.length
                ? 'bg-warn'
                : 'bg-go',
        )}
      />
      <span className={label}>
        {polling ? (
          <span role="status">Polling…</span>
        ) : finishedAt ? (
          <>Polled {relative(finishedAt)}</>
        ) : (
          'Not polled yet'
        )}
        {/* Not by colour alone: a late poll says so */}
        {!healthy && <span className="font-medium text-stop">, late</span>}
        {down.length > 0 && (
          <span className="text-warn max-lg:sr-only lg:block">{down.join(', ')} down</span>
        )}
      </span>
    </Link>
  )
}
