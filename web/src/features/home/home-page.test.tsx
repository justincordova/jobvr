import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryHistory, createRouter, RouterProvider } from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetSearches, rememberSearch } from '@/features/feed/search'
import { releaseCapture } from '@/features/feed/visit-session'
import type { Job } from '@/lib/types'
import { routeTree } from '@/router'

const job = (n: number, over: Partial<Job> = {}): Job =>
  ({
    id: String(n),
    title: `Role ${n}`,
    companyId: null,
    companyName: `Company ${n}`,
    tier: 'S',
    url: `https://x.test/${n}`,
    locations: ['Austin, TX'],
    matchedLocations: ['Austin, TX'],
    state: 'new',
    isNew: false,
    entryLevel: true,
    score: 100 - n,
    salaryMin: null,
    salaryMax: null,
    salaryRaw: null,
    effectiveAt: '2026-12-20T12:00:00.000Z',
    firstSeenAt: '2026-12-20T12:00:00.000Z',
    postedAt: null,
    appliedAt: null,
    closedAt: null,
    duplicateIds: [],
    sources: [],
    ...over,
  }) as unknown as Job

const list = (jobs: Job[], newJobs: Job[] = [], fresh = newJobs.length) => ({
  jobs,
  total: jobs.length,
  lastVisitAt: null,
  newSinceLastVisit: fresh,
  newJobs,
})

const envelope = (data: unknown) => Response.json({ success: true, data, error: null })

/** Home as the router opens it; `feed` null is a server that can't be reached. */
function openHome(feed: ReturnType<typeof list> | null, saved = list([])) {
  vi.stubGlobal('scrollTo', vi.fn())
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
  vi.stubGlobal('fetch', (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input)
    if (!feed) return Promise.reject(new TypeError('Failed to fetch'))
    if (url.includes('/postings')) return Promise.resolve(envelope({ days: [] }))
    if (url.includes('view=saved')) return Promise.resolve(envelope(saved))
    if (url.includes('view=')) return Promise.resolve(envelope(list([])))
    if (url.includes('/api/jobs')) return Promise.resolve(envelope(feed))
    return new Promise(() => {})
  })
  const router = createRouter({ routeTree, history: createMemoryHistory() })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

describe('Home', () => {
  beforeEach(() => {
    localStorage.clear()
    forgetSearches()
    releaseCapture()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('counts what Jobs lists, and opens all of it whatever was filtered there before', async () => {
    rememberSearch('feed', { tier: ['A'] })
    const router = openHome(list([job(1), job(2, { state: 'saved' })]))
    const card = await screen.findByRole('link', { name: /Open jobs\s*2/ })
    await userEvent.setup().click(card)
    await waitFor(() => expect(router.state.location.pathname).toBe('/jobs'))
    expect(router.state.location.search).toEqual({})
  })

  it('counts saved jobs that have closed, as the Saved list shows them', async () => {
    openHome(list([]), list([job(1, { state: 'saved', closedAt: '2026-12-21T12:00:00.000Z' })]))
    const card = await screen.findByRole('link', { name: /Saved\s*1/ })
    expect(card).toHaveTextContent('None still open')
  })

  it('shows every new job from the New card, not only the ones the API names', async () => {
    const fresh = Array.from({ length: 5 }, (_, i) => job(i + 1, { isNew: true }))
    openHome(list([...fresh, job(6)], fresh.slice(0, 2), 5))
    await userEvent.setup().click(await screen.findByRole('button', { name: /New\s*5/ }))
    expect(await screen.findByText('5 of 5')).toBeInTheDocument()
    expect(screen.queryByText('Role 6')).not.toBeInTheDocument()
  })

  it('goes to the search box on Jobs with /', async () => {
    openHome(list([job(1)]))
    await screen.findByText('Role 1')
    await userEvent.setup().keyboard('/')
    await waitFor(() => expect(document.activeElement).toHaveAttribute('id', 'feed-search'))
  })

  it('says a number is missing instead of loading forever', async () => {
    openHome(null)
    await waitFor(() => expect(screen.getAllByText('–')).toHaveLength(4))
  })
})
