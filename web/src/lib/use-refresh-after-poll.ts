import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { JOB_STATE_KEY } from '@/features/feed/use-job-actions'
import { api, queryKeys, savedCopySince, unwrap } from './api'

const CHECK_MS = 60_000
const BEHIND_CHECK_MS = 10_000
/** Everything a poll can change. */
const LISTS = [queryKeys.allJobs, queryKeys.postings, queryKeys.companies]

/**
 * The lists refetch when a poll finishes (seen through the settings check the poll
 * status already makes every minute), not on a timer: nothing changes between polls.
 * One that failed, or got the service worker's saved copy (a slow answer, a phone just
 * woken up), is tried again until it gets through, or it would stay old until the next poll.
 */
export function useRefreshAfterPoll() {
  const qc = useQueryClient()
  const [behind, setBehind] = useState(false)
  const { data, dataUpdatedAt } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.api.settings.$get()),
    refetchInterval: behind ? BEHIND_CHECK_MS : CHECK_MS,
  })
  const finished = data?.lastPollOkAt
  /** The poll the lists are from, and since when they're known to be good. */
  const shown = useRef({ poll: finished, since: 0 })
  const running = useRef(false)
  // On every check, not only when `finished` changes: that's what tries again
  useEffect(() => {
    if (!finished || running.current) return
    // The first check: the lists are loading right beside it
    shown.current.poll ??= finished
    if (finished === shown.current.poll && !savedCopySince(shown.current.since)) return
    // A save or hide on its way would flash back: left for the next check
    if (qc.isMutating({ mutationKey: JOB_STATE_KEY }) > 0) return
    const refresh = async () => {
      running.current = true
      const since = Date.now()
      await Promise.all(LISTS.map((queryKey) => qc.invalidateQueries({ queryKey })))
      const failed = LISTS.some((queryKey) =>
        qc
          .getQueryCache()
          .findAll({ queryKey, type: 'active' })
          .some((q) => q.state.status === 'error'),
      )
      const good = !failed && !savedCopySince(since)
      if (good) shown.current = { poll: finished, since }
      running.current = false
      setBehind(!good)
    }
    void refresh()
  }, [finished, dataUpdatedAt, qc])
}
