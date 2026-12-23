import { beforeEach, describe, expect, it } from 'vitest'
import { type Job, TIER_FILTERS, type TierFilter } from '@/lib/types'
import { homeList, jobsSearch, loadHomeFilters, saveHomeFilters, tierCounts } from './home-list'

const job = (id: string, tier: TierFilter, day: number, companyName = id) =>
  ({
    id,
    tier,
    companyName,
    effectiveAt: `2026-12-${String(day).padStart(2, '0')}T12:00:00.000Z`,
  }) as Job

// As the API sends it, best first
const JOBS = [job('a', 'B', 20), job('b', 'S', 10), job('c', 'S', 18), job('d', 'C', 22)]
const ids = (jobs: Job[]) => jobs.map((j) => j.id).join('')

describe('homeList', () => {
  it('keeps the best-first order it was given', () => {
    expect(ids(homeList(JOBS, { tiers: [], sort: 'best' }))).toBe('abcd')
  })

  it('sorts by newest, and by tier with the newest first in each', () => {
    expect(ids(homeList(JOBS, { tiers: [], sort: 'newest' }))).toBe('dacb')
    expect(ids(homeList(JOBS, { tiers: [], sort: 'tier' }))).toBe('cbad')
  })

  it('leads with at most two jobs per company, and still has the rest', () => {
    const jobs = [
      ...['a', 'b', 'c', 'd'].map((id) => job(id, 'S', 20, 'Palantir')),
      job('e', 'A', 20),
      job('f', 'B', 20),
    ]
    expect(ids(homeList(jobs, { tiers: [], sort: 'best' }))).toBe('abefcd')
    expect(ids(homeList(jobs, { tiers: [], sort: 'tier' }))).toBe('abcdef')
  })

  it('shows only the picked tiers', () => {
    expect(ids(homeList(JOBS, { tiers: ['S', 'C'], sort: 'best' }))).toBe('bcd')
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
    saveHomeFilters({ tiers: ['A'], sort: 'tier' })
    expect(loadHomeFilters()).toEqual({ tiers: ['A'], sort: 'tier' })
  })

  it('fall back when what was stored is damaged', () => {
    for (const raw of ['null', '{', '{"tiers":"S","sort":"x"}', '{"tiers":["Z"]}']) {
      localStorage.setItem('jobvr.home', raw)
      expect(loadHomeFilters()).toEqual({ tiers: [], sort: 'best' })
    }
  })

  it('carry over to Jobs, which has no order by tier', () => {
    expect(jobsSearch({ tiers: ['S'], sort: 'newest' })).toEqual({ tier: ['S'], sort: 'newest' })
    expect(jobsSearch({ tiers: [], sort: 'tier' })).toEqual({})
    expect(jobsSearch({ tiers: [...TIER_FILTERS], sort: 'best' })).toEqual({})
  })
})
