import { Link, useRouterState } from '@tanstack/react-router'
import { type MouseEvent, useState } from 'react'
import {
  Bookmark,
  Briefcase,
  Buildings,
  ChevronRight,
  Ellipsis,
  EyeOff,
  Gear,
  House,
  type Icon,
  Panel,
  Send,
  Terminal,
} from '@/components/icons'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { View } from '@/features/feed/search'
import { cn } from '@/lib/cn'
import { useSidebar } from '@/lib/use-sidebar'
import { IconTile, type Tone } from './icon-tile'
import { Logo } from './logo'
import { PollStatusLink } from './poll-status-link'

interface NavItem {
  label: string
  to: '/' | '/jobs' | '/companies' | '/logs' | '/settings'
  /** Which list, for the pages that share /jobs. */
  view?: View
  icon: Icon
  /** Its tile in the phone's More sheet. */
  tone?: Tone
}

const LISTS: NavItem[] = [
  { label: 'Home', to: '/', icon: House },
  { label: 'Jobs', to: '/jobs', icon: Briefcase },
  { label: 'Saved', to: '/jobs', view: 'saved', icon: Bookmark },
  { label: 'Applied', to: '/jobs', view: 'applied', icon: Send },
]
const HIDDEN: NavItem = {
  label: 'Hidden',
  to: '/jobs',
  view: 'hidden',
  icon: EyeOff,
  tone: 'neutral',
}
const PAGES: NavItem[] = [
  { label: 'Companies', to: '/companies', icon: Buildings, tone: 'info' },
  { label: 'Logs', to: '/logs', icon: Terminal, tone: 'go' },
  { label: 'Settings', to: '/settings', icon: Gear, tone: 'accent' },
]
const MORE = [HIDDEN, ...PAGES]

/** The nav item for the page on screen. */
// eslint-disable-next-line react-refresh/only-export-components
export function useCurrentPage(): string | undefined {
  return useRouterState({
    select: ({ location }) => {
      const view = (location.search as { view?: View }).view
      return [...LISTS, ...MORE].find(
        (i) =>
          i.to === location.pathname &&
          (i.to !== '/jobs' || i.view === (view === 'feed' ? undefined : view)),
      )?.label
    },
  })
}

/** Pressing the page you're on goes back to its top, as in a native app. */
function toTop(e: MouseEvent) {
  // Meant for a new tab or window
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  e.preventDefault()
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
}

/** Labels stay in place and fade as the sidebar's edge passes over them. */
const labelFade = (mini: boolean) =>
  cn(
    'whitespace-nowrap transition-opacity ease-(--ease-out)',
    mini ? 'opacity-0 duration-120' : 'opacity-100 delay-60 duration-200',
  )

function Wordmark({ mini = false }: { mini?: boolean }) {
  return (
    <Link to="/" className="flex h-8 items-center gap-2.5 rounded-md" aria-label="jobvr, Home">
      <Logo className="size-7 shrink-0" />
      <span
        className={cn('text-lg leading-none font-semibold tracking-[-0.035em]', labelFade(mini))}
      >
        jobvr
      </span>
    </Link>
  )
}

function SideLink({ item, active, mini }: { item: NavItem; active: boolean; mini: boolean }) {
  const Icon = item.icon
  return (
    <Link
      to={item.to}
      search={item.view && { view: item.view }}
      onClick={active ? toTop : undefined}
      // Every list shares /jobs, so which one is current is worked out here, not by the router
      activeOptions={{ exact: true, includeSearch: true, explicitUndefined: true }}
      aria-current={active ? 'page' : undefined}
      title={mini ? item.label : undefined}
      className={cn(
        'flex h-9 shrink-0 items-center gap-2.5 overflow-hidden rounded-md px-2.5 text-sm font-medium transition-colors duration-150 pointer-coarse:h-11',
        active ? 'bg-accent-soft text-accent-text' : 'text-dim hover:bg-raised hover:text-fg',
      )}
    >
      <Icon
        aria-hidden
        weight={active ? 'fill' : 'regular'}
        className={cn('size-[1.125rem] shrink-0', !active && 'text-faint')}
      />
      <span className={labelFade(mini)}>{item.label}</span>
    </Link>
  )
}

/** The left column on wide screens; it folds down to its icons. */
export function Sidebar() {
  const current = useCurrentPage()
  const { mini, toggle } = useSidebar()
  const link = (item: NavItem) => (
    <SideLink key={item.label} item={item} active={current === item.label} mini={mini} />
  )
  return (
    <header className="fixed inset-y-0 left-0 z-40 flex w-(--side) flex-col overflow-x-hidden overflow-y-auto border-r border-line px-3 py-4 transition-[width] duration-280 ease-(--ease-out)">
      <div
        className={cn(
          'relative mb-5 shrink-0 pl-[5px] transition-[height] duration-280 ease-(--ease-out)',
          mini ? 'h-17' : 'h-8',
        )}
      >
        <Wordmark mini={mini} />
        <button
          type="button"
          onClick={toggle}
          aria-expanded={!mini}
          aria-label={mini ? 'Expand sidebar' : 'Collapse sidebar'}
          title={`${mini ? 'Expand' : 'Collapse'} sidebar  [`}
          className={cn(
            'absolute top-0 right-[3px] grid size-8 place-items-center rounded-md text-faint transition-[translate,background-color,color] duration-280 ease-(--ease-out) after:absolute after:-inset-1.5 hover:bg-raised hover:text-fg',
            mini && 'translate-y-9',
          )}
        >
          <Panel aria-hidden className="size-[1.125rem]" />
        </button>
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
        {[...LISTS, HIDDEN].map(link)}
        <hr className="mx-2 my-3 border-line" />
        {PAGES.map(link)}
      </nav>
      <PollStatusLink mini={mini} className="mt-4 shrink-0 gap-2.5 overflow-hidden" />
    </header>
  )
}

/** The slim bar on top of small screens. */
export function TopBar() {
  return (
    <header className="sticky top-0 z-40 flex h-[calc(3.25rem+env(safe-area-inset-top))] items-center justify-between gap-4 bg-ground/85 pt-[env(safe-area-inset-top)] pr-[max(0.5rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] backdrop-blur-xl">
      <Wordmark />
      <PollStatusLink />
    </header>
  )
}

const tabClass = (active: boolean) =>
  cn(
    'flex flex-1 flex-col items-center justify-center gap-1 text-[0.6875rem] leading-none font-medium transition-colors duration-150 active:text-fg',
    active ? 'text-accent-text' : 'text-faint',
  )

function TabMark({ item, active }: { item: Pick<NavItem, 'icon' | 'label'>; active: boolean }) {
  const Icon = item.icon
  return (
    <>
      <Icon aria-hidden weight={active ? 'fill' : 'regular'} className="size-6" />
      {item.label}
    </>
  )
}

/** The four lists and everything else, within thumb reach on small screens. */
export function TabBar() {
  const current = useCurrentPage()
  const [open, setOpen] = useState(false)
  const inMore = MORE.some((i) => i.label === current)
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 flex h-(--dock) border-t border-line bg-panel/90 pr-[env(safe-area-inset-right)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] backdrop-blur-xl"
    >
      {LISTS.map((item) => {
        const active = current === item.label
        return (
          <Link
            key={item.label}
            to={item.to}
            search={item.view && { view: item.view }}
            onClick={active ? toTop : undefined}
            activeOptions={{ exact: true, includeSearch: true, explicitUndefined: true }}
            aria-current={active ? 'page' : undefined}
            className={tabClass(active)}
          >
            <TabMark item={item} active={active} />
          </Link>
        )
      })}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className={tabClass(inMore)}
      >
        <TabMark item={{ label: 'More', icon: Ellipsis }} active={inMore} />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="More" className="sm:max-w-sm">
          <ul className="-mx-2">
            {MORE.map(({ label, to, view, icon, tone }) => (
              <li key={label}>
                <Link
                  to={to}
                  search={view && { view }}
                  onClick={() => setOpen(false)}
                  className="flex h-14 items-center gap-3.5 rounded-lg px-2 text-base font-medium transition-colors active:bg-raised"
                >
                  <IconTile icon={icon} tone={tone} />
                  {label}
                  {current === label && (
                    <span className="text-xs font-normal text-faint">You’re here</span>
                  )}
                  <ChevronRight aria-hidden className="ml-auto size-4 text-faint" />
                </Link>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </nav>
  )
}
