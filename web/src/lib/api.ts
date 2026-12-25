import { createClient } from '@jobvr/api/client'
import { noteResponse } from './use-online'

export const api = createClient(window.location.origin)

class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

/**
 * A read the service worker answered from its saved copy (it marks those
 * X-Jobvr-Offline) predates any write made since. Right after a write, such a
 * copy would put back what the write changed (a Saved row reappearing), so for
 * a while it's refused: the query keeps what it shows until a later refetch.
 */
const FRESH_WRITE_MS = 30_000
let lastWrite = Number.NEGATIVE_INFINITY
const UNREACHABLE = 'Can’t reach jobvr. Check your connection or Tailscale.'

/** Called as every mutation starts and settles (see main.tsx). */
export function noteWrite() {
  lastWrite = Date.now()
}

type JsonOf<R> = R extends { json(): Promise<infer J> } ? J : never
export type DataOf<R> = Extract<JsonOf<R>, { success: true }> extends { data: infer D } ? D : never

let lastSavedCopy = Number.NEGATIVE_INFINITY

/** Whether any read since `time` got the service worker's saved copy, so what's shown may be old. */
export const savedCopySince = (time: number) => lastSavedCopy >= time

/** Awaits an RPC call and returns `data`, throwing ApiError for error envelopes. */
export async function unwrap<R extends { json(): Promise<unknown>; status: number }>(
  call: Promise<R>,
): Promise<DataOf<R>> {
  let res: R
  try {
    res = await call
  } catch {
    throw new ApiError(0, UNREACHABLE)
  }
  const headers = (res as unknown as { headers?: Headers }).headers
  const fromCache = headers?.get('X-Jobvr-Offline') === '1'
  noteResponse(fromCache)
  if (fromCache) lastSavedCopy = Date.now()
  if (fromCache && Date.now() - lastWrite < FRESH_WRITE_MS) {
    throw new ApiError(0, UNREACHABLE)
  }
  let body: unknown
  try {
    body = await res.json()
  } catch {
    throw new ApiError(res.status, `Unexpected response (${res.status})`)
  }
  if (!body || typeof body !== 'object' || !('success' in body) || body.success !== true) {
    const b = (body ?? {}) as { message?: string; error?: string }
    throw new ApiError(res.status, b.message ?? b.error ?? `Request failed (${res.status})`)
  }
  return (body as unknown as { data: DataOf<R> }).data
}

export const queryKeys = {
  jobs: (params: object) => ['jobs', params] as const,
  allJobs: ['jobs'] as const,
  // Apart from the job lists: saving or hiding a job doesn't change it, so no refetch
  postings: ['postings'] as const,
  companies: ['companies'] as const,
  settings: ['settings'] as const,
  logs: ['logs'] as const,
}
