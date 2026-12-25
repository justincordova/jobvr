import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { queryKeys, unwrap } from './api'
import { useRefreshAfterPoll } from './use-refresh-after-poll'

type Reply = { data: unknown; saved?: boolean } | Error
let poll = ''
let jobs: Reply = { data: null }
let reads = 0

const reply = async (r: Reply) => {
  if (r instanceof Error) throw r
  return new Response(JSON.stringify({ success: true, data: r.data }), {
    headers: r.saved ? { 'X-Jobvr-Offline': '1' } : {},
  })
}
vi.mock('@jobvr/api/client', () => ({
  createClient: () => ({
    api: { settings: { $get: () => reply({ data: { lastPollOkAt: poll } }) } },
  }),
}))

function Page() {
  useRefreshAfterPoll()
  const { data } = useQuery({
    queryKey: queryKeys.jobs({}),
    queryFn: () => {
      reads++
      return unwrap(reply(jobs)) as Promise<unknown>
    },
  })
  return <p>{String(data)}</p>
}

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))
const open = async () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const view = render(
    <QueryClientProvider client={client}>
      <Page />
    </QueryClientProvider>,
  )
  await wait(100)
  return view.container
}

beforeEach(() => {
  vi.useFakeTimers()
  poll = '2026-12-25T12:00:00Z'
  jobs = { data: 'first' }
  reads = 0
})
afterEach(() => vi.useRealTimers())

it('shows what a poll found within a minute, and asks for nothing between polls', async () => {
  const page = await open()
  expect(page).toHaveTextContent('first')
  await wait(180_000)
  expect(reads).toBe(1)
  poll = '2026-12-25T12:10:00Z'
  jobs = { data: 'second' }
  await wait(60_000)
  expect(page).toHaveTextContent('second')
  await wait(180_000)
  expect(reads).toBe(2)
})

it.each([
  ['got a saved copy', { data: 'first', saved: true }],
  ['failed', new Error('offline')],
])('tries again soon when the refetch %s', async (_, missed) => {
  const page = await open()
  poll = '2026-12-25T12:10:00Z'
  jobs = missed
  await wait(60_000)
  expect(page).toHaveTextContent('first')
  jobs = { data: 'second' }
  await wait(11_000)
  expect(page).toHaveTextContent('second')
  const settled = reads
  await wait(180_000)
  expect(reads).toBe(settled)
})

it('replaces a saved copy the page opened with', async () => {
  jobs = { data: 'saved', saved: true }
  const page = await open()
  expect(page).toHaveTextContent('saved')
  jobs = { data: 'live' }
  await wait(61_000)
  expect(page).toHaveTextContent('live')
})
