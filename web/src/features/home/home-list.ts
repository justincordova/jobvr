import type { FeedSearch } from '@/features/feed/search'
import { type Job, TIER_FILTERS, type TierFilter } from '@/lib/types'

export const HOME_SORTS = ['best', 'newest', 'tier'] as const
export type HomeSort = (typeof HOME_SORTS)[number]

export interface HomeFilters {
  /** None picked is every tier. */
  tiers: TierFilter[]
  sort: HomeSort
}

const byNewest = (a: Job, b: Job) => b.effectiveAt.localeCompare(a.effectiveAt)
const rank = (j: Job) => TIER_FILTERS.indexOf(j.tier)

const PER_COMPANY = 2

/** Best first, but past its best two a company waits behind the others: one that posts ten roles at once would fill the list. */
function spreadCompanies(jobs: Job[]): Job[] {
  const seen = new Map<string, number>()
  const first: Job[] = []
  const rest: Job[] = []
  for (const j of jobs) {
    const n = seen.get(j.companyName) ?? 0
    seen.set(j.companyName, n + 1)
    ;(n < PER_COMPANY ? first : rest).push(j)
  }
  return [...first, ...rest]
}

/** The jobs to show, from a list that arrives best first. */
export function homeList(jobs: readonly Job[], { tiers, sort }: HomeFilters): Job[] {
  const picked = tiers.length ? jobs.filter((j) => tiers.includes(j.tier)) : [...jobs]
  if (sort === 'newest') return picked.sort(byNewest)
  if (sort === 'tier') return picked.sort((a, b) => rank(a) - rank(b) || byNewest(a, b))
  return spreadCompanies(picked)
}

/** Each tier that has jobs, best first. */
export function tierCounts(jobs: readonly Job[]) {
  return TIER_FILTERS.map((tier) => ({
    tier,
    count: jobs.filter((j) => j.tier === tier).length,
  })).filter((t) => t.count > 0)
}

/**
 * The same choice on the Jobs page, which has no order by tier. Every tier is no filter:
 * Home only has the tracked ones, and picking them all there would add the rest.
 */
export const jobsSearch = ({ tiers, sort }: HomeFilters): FeedSearch => ({
  ...(tiers.length > 0 && tiers.length < TIER_FILTERS.length && { tier: tiers }),
  ...(sort === 'newest' && { sort }),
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
      sort: HOME_SORTS.find((s) => s === raw?.sort) ?? 'best',
    }
  } catch {
    return { tiers: [], sort: 'best' }
  }
}

export function saveHomeFilters(filters: HomeFilters) {
  try {
    localStorage.setItem(KEY, JSON.stringify(filters))
  } catch {
    // Private mode or full storage: the choice still lasts for this visit
  }
}
