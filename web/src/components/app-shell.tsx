import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Outlet, useRouterState } from '@tanstack/react-router'
import { useEffect, useRef } from 'react'
import { ScrollNav } from '@/components/scroll-nav'
import { useApplyPrompt } from '@/features/feed/use-apply-prompt'
import { JOB_STATE_KEY } from '@/features/feed/use-job-actions'
import { api, queryKeys, unwrap } from '@/lib/api'
import { useMedia } from '@/lib/use-media'
import { Sidebar, TabBar, TopBar, useCurrentPage } from './nav'

/**
 * Job lists refetch when a poll finishes (seen through the settings check the
 * poll status already makes every minute), not on a timer: nothing changes between polls.
 */
function useRefreshAfterPoll() {
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: queryKeys.settings,
    queryFn: () => unwrap(api.api.settings.$get()),
    refetchInterval: 60_000,
  })
  const finished = data?.lastPollOkAt
  const seen = useRef(finished)
  useEffect(() => {
    if (finished && seen.current && finished !== seen.current) {
      void qc.invalidateQueries({ queryKey: queryKeys.postings })
      // A save or hide on its way would flash back; its own settling refetches anyway
      if (qc.isMutating({ mutationKey: JOB_STATE_KEY }) === 0) {
        void qc.invalidateQueries({ queryKey: queryKeys.allJobs })
      }
    }
    seen.current = finished
  }, [finished, qc])
}

export function AppShell() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const page = useCurrentPage()
  // Tailwind's `lg`, where --side opens (index.css)
  const sidebar = useMedia('(min-width: 64rem)', true)
  useRefreshAfterPoll()
  useApplyPrompt()

  useEffect(() => {
    document.title = page && page !== 'Home' ? `${page} · jobvr` : 'jobvr'
  }, [page])

  return (
    <div className="flex min-h-dvh flex-col pl-(--side) transition-[padding] duration-280 ease-(--ease-out)">
      {sidebar ? <Sidebar /> : <TopBar />}
      <main
        key={pathname}
        className="mx-auto w-full max-w-[84rem] flex-1 animate-page pt-5 pr-[max(1rem,env(safe-area-inset-right))] pb-[calc(2.5rem+var(--dock))] pl-[max(1rem,env(safe-area-inset-left))] in-data-savebar:pb-[calc(7rem+var(--dock))] sm:pt-7 sm:pr-[max(1.5rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] lg:px-10 lg:pt-8"
      >
        <Outlet />
      </main>
      <ScrollNav />
      {!sidebar && <TabBar />}
    </div>
  )
}
