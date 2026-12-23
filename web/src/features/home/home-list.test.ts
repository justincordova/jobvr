import { beforeEach, describe, expect, it } from 'vitest'
import { type Job, TIER_FILTERS, type TierFilter } from '@/lib/types'
import { homeList, jobsSearch, loadHomeFilters, saveHomeFilters, tierCounts } from './home-list'

const job = (id: string, tier: TierFilter, day: number) =>
  ({
    id,
    tier,
    effectiveAt: `2026-12-${String(day).padStart(2, '0')}T12:00:00.000Z`,
  }) as Job

const JOBS = [job('a', 'B', 20), job('b', 'S', 10), job('c', 'S', 18), job('d', 'C', 22)]
const ids = (jobs: Job[]) => jobs.map((j) => j.id).join('')

describe('homeList', () => {
  it('is newest first, or the same reversed', () => {
    expect(ids(homeList(JOBS, { tiers: [], sort: 'newest' }))).toBe('dacb')
    expect(ids(homeList(JOBS, { tiers: [], sort: 'oldest' }))).toBe('bcad')
  })

  it('shows only the picked tiers', () => {
    expect(ids(homeList(JOBS, { tiers: ['S', 'C'], sort: 'newest' }))).toBe('dcb')
  })
})

describe('tierCounts', () => {
  it('counts each tier that has jobs', () => {
    expect(tierCounts(JOBS)).toEqual([
      { tier: 'S', count: 2 },
      { tier: 'B', count: 1 },
      { tier: 'C', count: 1 },
    ])
  })
})

describe('home filters', () => {
  beforeEach(() => localStorage.clear())

  it('are remembered in this browser', () => {
    saveHomeFilters({ tiers: ['A'], sort: 'oldest' })
    expect(loadHomeFilters()).toEqual({ tiers: ['A'], sort: 'oldest' })
  })

  it('fall back when what was stored is damaged', () => {
    for (const raw of [
      'null',
      '{',
      '{"tiers":"S","sort":"x"}',
      '{"sort":"best"}',
      '{"tiers":["Z"]}',
    ]) {
      localStorage.setItem('jobvr.home', raw)
      expect(loadHomeFilters()).toEqual({ tiers: [], sort: 'newest' })
    }
  })

  it('carry over to Jobs', () => {
    expect(jobsSearch({ tiers: ['S'], sort: 'oldest' })).toEqual({ tier: ['S'], sort: 'oldest' })
    expect(jobsSearch({ tiers: [], sort: 'newest' })).toEqual({})
    expect(jobsSearch({ tiers: [...TIER_FILTERS], sort: 'newest' })).toEqual({})
  })
})
