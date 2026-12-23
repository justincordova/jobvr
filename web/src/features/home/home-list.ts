import type { FeedSearch, Sort } from '@/features/feed/search'
import { type Job, TIER_FILTERS, type TierFilter } from '@/lib/types'

export interface HomeFilters {
  /** None picked is every tier. */
  tiers: TierFilter[]
  sort: Sort
}

/** The jobs in the picked tiers, in posting order. */
export function homeList(jobs: readonly Job[], { tiers, sort }: HomeFilters): Job[] {
  const picked = tiers.length ? jobs.filter((j) => tiers.includes(j.tier)) : [...jobs]
  picked.sort((a, b) => b.effectiveAt.localeCompare(a.effectiveAt))
  return sort === 'oldest' ? picked.reverse() : picked
}

/** Each tier that has jobs, best first. */
export function tierCounts(jobs: readonly Job[]) {
  return TIER_FILTERS.map((tier) => ({
    tier,
    count: jobs.filter((j) => j.tier === tier).length,
  })).filter((t) => t.count > 0)
}

/**
 * The same choice on the Jobs page. Every tier is no filter: Home only has the tracked
 * ones, and picking them all there would add the rest.
 */
export const jobsSearch = ({ tiers, sort }: HomeFilters): FeedSearch => ({
  ...(tiers.length > 0 && tiers.length < TIER_FILTERS.length && { tier: tiers }),
  ...(sort === 'oldest' && { sort }),
})

const KEY = 'jobvr.home'

export function loadHomeFilters(): HomeFilters {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as {
      tiers?: unknown
      sort?: unknown
    } | null
    const tiers = Array.isArray(raw?.tiers) ? raw.tiers : []
    return {
      tiers: TIER_FILTERS.filter((t) => tiers.includes(t)),
      sort: raw?.sort === 'oldest' ? 'oldest' : 'newest',
    }
  } catch {
    return { tiers: [], sort: 'newest' }
  }
}

export function saveHomeFilters(filters: HomeFilters) {
  try {
    localStorage.setItem(KEY, JSON.stringify(filters))
  } catch {
    // Private mode or full storage: the choice still lasts for this visit
  }
}
