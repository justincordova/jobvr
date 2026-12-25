import { Outlet, useRouterState } from '@tanstack/react-router'
import { useEffect } from 'react'
import { ScrollNav } from '@/components/scroll-nav'
import { useApplyPrompt } from '@/features/feed/use-apply-prompt'
import { useMedia } from '@/lib/use-media'
import { useRefreshAfterPoll } from '@/lib/use-refresh-after-poll'
import { Sidebar, TabBar, TopBar, useCurrentPage } from './nav'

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
