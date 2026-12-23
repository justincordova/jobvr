import {
  createRootRoute,
  createRoute,
  createRouter,
  lazyRouteComponent,
  redirect,
} from '@tanstack/react-router'
import { AppShell } from '@/components/app-shell'
import { JobsPage } from '@/features/feed/jobs-page'
import { isBlankSearch, parseFeedSearch, recallSearch } from '@/features/feed/search'
import { HomePage } from '@/features/home/home-page'

// Home and the lists load first; the other pages load on the way there (preloaded on hover or tap)
const rootRoute = createRootRoute({ component: AppShell })

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  validateSearch: parseFeedSearch,
  // The lists used to live here; old links and home-screen shortcuts carry a view or filters
  beforeLoad: ({ search }) => {
    if (search.view || !isBlankSearch(search))
      throw redirect({ to: '/jobs', search, replace: true })
  },
  component: HomePage,
})

const jobsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/jobs',
  validateSearch: parseFeedSearch,
  // A bare list (a tab, a reload) opens with the filters last used in it
  beforeLoad: ({ search }) => {
    const last = recallSearch(search.view ?? 'feed')
    if (isBlankSearch(search) && !isBlankSearch(last)) {
      throw redirect({ to: '/jobs', search: last, replace: true })
    }
  },
  component: JobsPage,
})

// Applied was its own page for a while
const appliedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/applied',
  validateSearch: parseFeedSearch,
  beforeLoad: ({ search }) => {
    throw redirect({ to: '/jobs', search: { ...search, view: 'applied' }, replace: true })
  },
})

const companiesRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/companies',
  component: lazyRouteComponent(
    () => import('@/features/companies/companies-page'),
    'CompaniesPage',
  ),
})

// Companies are added automatically now; old links to Suggested land on Companies
const suggestedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/suggested',
  beforeLoad: () => {
    throw redirect({ to: '/companies', replace: true })
  },
})

const settingsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/settings',
  component: lazyRouteComponent(() => import('@/features/settings/settings-page'), 'SettingsPage'),
})

const logsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/logs',
  component: lazyRouteComponent(() => import('@/features/logs/logs-page'), 'LogsPage'),
})

export const routeTree = rootRoute.addChildren([
  homeRoute,
  jobsRoute,
  appliedRoute,
  companiesRoute,
  suggestedRoute,
  settingsRoute,
  logsRoute,
])

export const router = createRouter({
  routeTree,
  defaultPreload: 'intent',
  scrollRestoration: true,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
