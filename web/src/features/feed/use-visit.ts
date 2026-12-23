import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { api, queryKeys, unwrap } from '@/lib/api'
import type { JobList } from '@/lib/types'
import { useOnline } from '@/lib/use-online'
import {
  captureFirstResponse,
  releaseCapture,
  sessionNewCount,
  sessionNewJobs,
  startNewVisitIfAway,
} from './visit-session'

// Kept with the job lists, so Save, Hide and Applied (and their undo) update them too
const NEW_KEY = queryKeys.jobs({ new: 'since-visit' })

/**
 * What's new since the last visit, held for the whole of this one. `list` is the feed as
 * this page loads it; `counts` is whether looking at it is a visit (see `countsAsVisit`).
 */
export function useVisit(
  list: { data: JobList | undefined; isPlaceholderData: boolean; isFetching: boolean },
  counts: boolean,
) {
  const qc = useQueryClient()
  const online = useOnline()
  const kept = useQuery<JobList>({
    queryKey: NEW_KEY,
    queryFn: skipToken,
    gcTime: Number.POSITIVE_INFINITY,
  })
  const { mutate: recordVisit } = useMutation({
    mutationFn: () => unwrap(api.api.jobs.visit.$post()),
    onError: releaseCapture,
  })

  // Back after a long time in the background: a new visit, captured from the refetch
  const [visit, setVisit] = useState(0)
  useEffect(() => {
    const onReturn = () => {
      if (!startNewVisitIfAway()) return
      qc.setQueryData<JobList>(NEW_KEY, (d) => d && { ...d, jobs: [] })
      setVisit((n) => n + 1)
      void qc.invalidateQueries({ queryKey: queryKeys.allJobs })
    }
    document.addEventListener('visibilitychange', onReturn)
    return () => document.removeEventListener('visibilitychange', onReturn)
  }, [qc])

  const { data, isPlaceholderData, isFetching } = list
  useEffect(() => {
    // The service worker's saved copy would lock in a stale "new since last visit", and
    // so would the list from before a refetch that's under way
    if (!counts || !online || !data || isPlaceholderData || isFetching) return
    if (captureFirstResponse(data)) {
      qc.setQueryData<JobList>(NEW_KEY, { ...data, jobs: data.newJobs })
      recordVisit()
    }
  }, [counts, online, data, isPlaceholderData, isFetching, visit, recordVisit, qc])

  const all = kept.data?.jobs ?? sessionNewJobs()
  // Ones applied to or hidden since are dealt with
  const jobs = all.filter((j) => j.state === 'new' || j.state === 'saved')
  return { jobs, count: Math.max(sessionNewCount() - (all.length - jobs.length), jobs.length) }
}
