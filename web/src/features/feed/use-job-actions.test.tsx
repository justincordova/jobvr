import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from '@/components/toast'
import { queryKeys } from '@/lib/api'
import type { Job, JobList } from '@/lib/types'
import { JOB_UNDO_SCOPE, useJobActions } from './use-job-actions'

const APPLIED_AT = '2026-11-02T15:00:00.000Z'
const KEY = queryKeys.jobs({ view: 'applied' })

const list = (job: Partial<Job>) =>
  ({
    jobs: [
      {
        id: 'gh:1',
        title: 'SWE',
        companyName: 'Acme',
        state: 'applied',
        appliedAt: APPLIED_AT,
        ...job,
      },
    ],
    total: 1,
  }) as JobList

const cachedJob = (qc: QueryClient) => qc.getQueryData<JobList>(KEY)?.jobs[0]
const appliedAt = (qc: QueryClient) => cachedJob(qc)?.appliedAt

const ok = () => Response.json({ success: true, data: {} })

const setup = (job: Partial<Job>) => {
  const qc = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  qc.setQueryData(KEY, list(job))
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  )
  const { result } = renderHook(() => useJobActions(), { wrapper })
  return { qc, result }
}

/** The first request waits until `fail` is called, then the server refuses it. */
const failFirstRequest = () => {
  const gate: { fail?: () => void } = {}
  const fetch = vi.fn(async () => ok())
  fetch.mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        gate.fail = () =>
          resolve(Response.json({ success: false, message: 'Server said no' }, { status: 500 }))
      }),
  )
  vi.stubGlobal('fetch', fetch)
  return gate
}

describe('useJobActions', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ok()),
    )
  })
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('puts the original applied date back on Undo of Not applied', async () => {
    const { qc, result } = setup({})

    act(() => result.current.setState.mutate({ id: 'gh:1', state: 'new' }))
    await waitFor(() => expect(result.current.setState.isSuccess).toBe(true))
    expect(appliedAt(qc)).toBeNull()

    act(() => void toast.undoLatest(JOB_UNDO_SCOPE))
    await waitFor(() => expect(cachedJob(qc)?.state).toBe('applied'))
    expect(appliedAt(qc)).toBe(APPLIED_AT)
  })

  it('keeps each quick Hide undoable', async () => {
    const { qc, result } = setup({
      state: 'new',
      appliedAt: null,
      title: 'SWE',
      companyName: 'Acme',
    })
    qc.setQueryData(KEY, {
      jobs: [
        { id: 'gh:1', state: 'new', appliedAt: null, title: 'SWE', companyName: 'Acme' },
        { id: 'gh:2', state: 'new', appliedAt: null, title: 'SWE', companyName: 'Beta' },
      ],
      total: 2,
    } as JobList)
    const state = (id: string) =>
      qc.getQueryData<JobList>(KEY)?.jobs.find((j) => j.id === id)?.state

    act(() => result.current.setState.mutate({ id: 'gh:1', state: 'hidden' }))
    await waitFor(() => expect(result.current.setState.isSuccess).toBe(true))
    act(() => result.current.setState.mutate({ id: 'gh:2', state: 'hidden' }))
    await waitFor(() => expect(result.current.setState.variables?.id).toBe('gh:2'))
    await waitFor(() => expect(result.current.setState.isSuccess).toBe(true))

    // Two toasts, not one: the first Hide's Undo is still there
    act(() => void toast.undoLatest(JOB_UNDO_SCOPE))
    act(() => void toast.undoLatest(JOB_UNDO_SCOPE))
    await waitFor(() => expect([state('gh:1'), state('gh:2')]).toEqual(['new', 'new']))
  })

  it('rolls a refused state change back', async () => {
    const gate = failFirstRequest()
    const { qc, result } = setup({ state: 'new', appliedAt: null })

    act(() => result.current.setState.mutate({ id: 'gh:1', state: 'saved' }))
    await waitFor(() => expect(gate.fail).toBeDefined())
    expect(cachedJob(qc)?.state).toBe('saved')
    act(() => gate.fail?.())
    await waitFor(() => expect(result.current.setState.isError).toBe(true))
    expect(cachedJob(qc)?.state).toBe('new')
  })

  it('keeps a newer state when an earlier change is refused', async () => {
    const gate = failFirstRequest()
    const { qc, result } = setup({ state: 'new', appliedAt: null })

    act(() => {
      result.current.setState.mutate({ id: 'gh:1', state: 'saved' })
      result.current.setState.mutate({ id: 'gh:1', state: 'hidden' })
    })
    await waitFor(() => expect(cachedJob(qc)?.state).toBe('hidden'))
    await waitFor(() => expect(gate.fail).toBeDefined())
    act(() => gate.fail?.())
    await waitFor(() => expect(result.current.setState.isSuccess).toBe(true))
    expect(cachedJob(qc)?.state).toBe('hidden')
  })

  it('keeps a newer stage when an earlier one is refused', async () => {
    const gate = failFirstRequest()
    const { qc, result } = setup({ stage: null })

    act(() => {
      result.current.setStage.mutate({ id: 'gh:1', stage: 'interviewing' })
      result.current.setStage.mutate({ id: 'gh:1', stage: 'offer' })
    })
    await waitFor(() => expect(cachedJob(qc)?.stage).toBe('offer'))
    await waitFor(() => expect(gate.fail).toBeDefined())
    act(() => gate.fail?.())
    await waitFor(() => expect(result.current.setStage.isSuccess).toBe(true))
    expect(cachedJob(qc)?.stage).toBe('offer')
  })
})
