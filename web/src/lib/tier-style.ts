import type { TierFilter } from '@/lib/types'

/** A colour per tier, strongest at the top: S is the only solid one. */
export const TIER_BADGE: Record<TierFilter, string> = {
  S: 'bg-linear-135 from-[#4f51d8] to-[#9a4bd0] text-white',
  A: 'bg-accent/15 text-accent-text',
  B: 'bg-[#36a3ee]/18 text-info',
  C: 'bg-[#f0a530]/20 text-warn',
  D: 'bg-raised text-dim',
  Unlisted: 'bg-raised text-faint',
}

/** Chart and list marks in the same colours. */
export const TIER_DOT: Record<TierFilter, string> = {
  S: 'bg-[#8a4fd6]',
  A: 'bg-[#5f6be8]',
  B: 'bg-[#36a3ee]',
  C: 'bg-[#f0a530]',
  D: 'bg-faint',
  Unlisted: 'bg-line-strong',
}

export const TIER_TEXT: Record<TierFilter, string> = {
  S: 'text-plum',
  A: 'text-accent-text',
  B: 'text-info',
  C: 'text-warn',
  D: 'text-dim',
  Unlisted: 'text-faint',
}
