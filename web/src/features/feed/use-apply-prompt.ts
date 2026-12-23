import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { toast } from '@/components/toast'
import { queryKeys } from '@/lib/api'
import type { JobList } from '@/lib/types'
import { takeReturned } from './apply-prompt'
import { useJobActions } from './use-job-actions'

const APPLY_PROMPT = 'apply-prompt'

/** Every loaded job list, the newest copy first. */
const loadedLists = (qc: QueryClient): JobList[] =>
  qc
    .getQueryCache()
    .findAll({ queryKey: queryKeys.allJobs })
    .filter((q) => q.state.data !== undefined)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
    .map((q) => q.state.data as JobList)

/**
 * The job while its newest copy is still new or saved (an action here changes every
 * list's copy at once). A job in no list any more was decided some other way.
 */
function undecidedJob(qc: QueryClient, id: string) {
  for (const list of loadedLists(qc)) {
    const job = list.jobs.find((j) => j.id === id)
    if (job) return job.state === 'new' || job.state === 'saved' ? job : undefined
  }
  return undefined
}

/** Back from a posting opened here: offers Mark applied (see apply-prompt.ts). */
export function useApplyPrompt() {
  const qc = useQueryClient()
  const { act } = useJobActions()

  useEffect(() => {
    let askedAbout: string | null = null

    const ask = () => {
      if (document.visibilityState !== 'visible' || loadedLists(qc).length === 0) return
      const id = takeReturned()
      const job = id ? undecidedJob(qc, id) : undefined
      if (!job) return
      const title = job.title.length > 50 ? `${job.title.slice(0, 48).trimEnd()}…` : job.title
      toast.dismiss(APPLY_PROMPT)
      askedAbout = job.id
      toast(`Did you apply to ${title} at ${job.companyName}?`, {
        tone: 'info',
        duration: 20_000,
        key: APPLY_PROMPT,
        action: { label: 'Mark applied', onClick: () => act(job, 'applied') },
      })
    }

    // Once a list loads too, for an installed app reloaded while the posting was open
    let ready = loadedLists(qc).length > 0
    ask()
    const unsubscribe = qc.getQueryCache().subscribe(() => {
      if (!ready && loadedLists(qc).length > 0) {
        ready = true
        ask()
      }
      if (!askedAbout) return
      if (!toast.isOpen(APPLY_PROMPT)) {
        askedAbout = null
      } else if (!undecidedJob(qc, askedAbout)) {
        // The question is moot once the job is applied or hidden some other way
        askedAbout = null
        toast.dismiss(APPLY_PROMPT)
      }
    })
    document.addEventListener('visibilitychange', ask)
    return () => {
      unsubscribe()
      document.removeEventListener('visibilitychange', ask)
    }
  }, [qc, act])
}
