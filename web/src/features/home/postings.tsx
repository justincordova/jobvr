import { useQuery } from '@tanstack/react-query'
import { ChartBar } from '@/components/icons'
import { Skeleton } from '@/components/page'
import { api, queryKeys, unwrap } from '@/lib/api'
import { cn } from '@/lib/cn'
import { Section } from './section'

const noon = (date: string) => new Date(`${date}T12:00:00`)
const longDay = (date: string) =>
  noon(date).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })

/** How many roles went up each day, so a slow morning reads as slow and not as broken. */
export function Postings() {
  const { data, isError } = useQuery({
    queryKey: queryKeys.postings,
    queryFn: () => unwrap(api.api.jobs.postings.$get()),
    // Only a poll changes it, and the app shell refetches it after one
    staleTime: 10 * 60_000,
  })
  const days = data?.days ?? []
  const most = Math.max(1, ...days.map((d) => d.count))
  const total = days.reduce((n, d) => n + d.count, 0)
  return (
    <Section
      title="New postings"
      icon={ChartBar}
      tone="plum"
      className="grow"
      aside={data && <span>{total} total</span>}
    >
      {data ? (
        // Takes up the height the card beside it leaves
        <div className="relative min-h-36 flex-1 @min-[68rem]:min-h-24">
          <ol className="absolute inset-0 flex gap-0.5">
            {days.map((d, i) => {
              const today = i === days.length - 1
              return (
                <li
                  key={d.date}
                  title={`${longDay(d.date)}: ${d.count}`}
                  className="group/day flex min-w-0 flex-1 flex-col justify-end text-center text-[0.6875rem] leading-none"
                >
                  <span className="sr-only">
                    {longDay(d.date)}: {d.count}
                  </span>
                  <span
                    aria-hidden
                    className={cn('mb-1.5', today ? 'font-semibold text-fg' : 'text-faint')}
                  >
                    {d.count}
                  </span>
                  <span
                    aria-hidden
                    className={cn(
                      'min-h-[3px] rounded-[3px] transition-colors',
                      today ? 'bg-accent' : 'bg-accent/25 group-hover/day:bg-accent/45',
                    )}
                    // The numbers above and the days below take the rest of the height
                    style={{ height: `${(d.count / most) * 70}%` }}
                  />
                  <span
                    aria-hidden
                    className={cn('pt-2', today ? 'font-semibold text-fg' : 'text-faint')}
                  >
                    {noon(d.date).toLocaleDateString(undefined, { weekday: 'narrow' })}
                  </span>
                </li>
              )
            })}
          </ol>
        </div>
      ) : isError ? (
        <p className="text-sm text-dim">Couldn’t load the last two weeks.</p>
      ) : (
        <Skeleton className="h-36" />
      )}
    </Section>
  )
}
