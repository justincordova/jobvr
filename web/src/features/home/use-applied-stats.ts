import { useQuery } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { api, queryKeys, unwrap } from '@/lib/api'
import { toDateInput } from '@/lib/format'
import { appliedStats } from './applied-stats'

/** Up to a year, like GitHub. */
export const MAX_WEEKS = 53
// Every applied job, whatever the Applied list's filters, so the numbers are the whole story
const QUERY = { view: 'applied', limit: '5000' } as const

/** Noon today, local time; it turns over at midnight while the page stays open. */
function useToday() {
  const [date, setDate] = useState(() => toDateInput(new Date().toISOString()))
  useEffect(() => {
    const now = new Date()
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const timer = setTimeout(
      () => setDate(toDateInput(new Date().toISOString())),
      midnight.getTime() - now.getTime() + 1000,
    )
    return () => clearTimeout(timer)
  }, [date])
  return useMemo(() => new Date(`${date}T12:00:00`), [date])
}

/** The applications behind Home's numbers and the activity graph, latest first. */
export function useAppliedStats() {
  const today = useToday()
  const { data, isError } = useQuery({
    queryKey: queryKeys.jobs(QUERY),
    queryFn: () => unwrap(api.api.jobs.$get({ query: QUERY })),
  })
  // An optimistic 'Not applied' leaves the job in the cache until the refetch
  const recent = useMemo(() => data?.jobs.filter((j) => j.state === 'applied'), [data])
  const stats = useMemo(() => recent && appliedStats(recent, today, MAX_WEEKS), [recent, today])
  return { stats, recent, failed: isError && !data, today }
}
