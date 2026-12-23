import { createMemoryHistory } from '@tanstack/react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { forgetSearches, rememberSearch } from '@/features/feed/search'
import { router } from './router'

const open = async (url: string) => {
  router.update({ ...router.options, history: createMemoryHistory({ initialEntries: [url] }) })
  await router.load()
  const { pathname, search } = router.state.location
  return { pathname, search: JSON.parse(JSON.stringify(search)) as object }
}

describe('routes', () => {
  beforeEach(() => {
    localStorage.clear()
    forgetSearches()
  })

  it('opens on Home', async () => {
    expect(await open('/')).toEqual({ pathname: '/', search: {} })
  })

  it('sends old list links and shortcuts to Jobs, filters and all', async () => {
    expect(await open('/?view=saved')).toEqual({ pathname: '/jobs', search: { view: 'saved' } })
    expect(await open('/?age=today')).toEqual({ pathname: '/jobs', search: { age: 'today' } })
    expect(await open('/applied')).toEqual({ pathname: '/jobs', search: { view: 'applied' } })
  })

  it('opens a bare list with the filters last used in it, and only that list', async () => {
    rememberSearch('feed', { age: '3d' })
    expect(await open('/jobs')).toEqual({ pathname: '/jobs', search: { age: '3d' } })
    expect(await open('/jobs?view=saved')).toEqual({ pathname: '/jobs', search: { view: 'saved' } })
  })
})
