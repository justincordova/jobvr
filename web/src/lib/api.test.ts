import { describe, expect, it } from 'vitest'
import { noteWrite, unwrap } from './api'

const savedCopy = () =>
  Promise.resolve({
    status: 200,
    headers: new Headers({ 'X-Jobvr-Offline': '1' }),
    json: async () => ({ success: true as const, data: 'old list' }),
  })

describe('unwrap', () => {
  it('uses the service worker’s saved copy, but not right after a write', async () => {
    await expect(unwrap(savedCopy())).resolves.toBe('old list')
    noteWrite()
    await expect(unwrap(savedCopy())).rejects.toThrow('Can’t reach jobvr')
  })
})
