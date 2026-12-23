import type { TierFilter } from '@/lib/types'

/** A colour per tier, strongest at the top: S is the only solid one. */
export const TIER_BADGE: Record<TierFilter, string> = {
  S: 'bg-accent text-accent-ink',
  A: 'bg-accent/15 text-accent-text',
  B: 'bg-[#36a3ee]/18 text-info',
  C: 'bg-[#f0a530]/20 text-warn',
  D: 'bg-raised text-dim',
  Unlisted: 'bg-raised text-faint',
}

/** Chart and list marks in the same colours. */
export const TIER_DOT: Record<TierFilter, string> = {
  S: 'bg-accent',
  A: 'bg-accent/45',
  B: 'bg-[#36a3ee]',
  C: 'bg-[#f0a530]',
  D: 'bg-faint',
  Unlisted: 'bg-line-strong',
}

export const TIER_TEXT: Record<TierFilter, string> = {
  S: 'text-accent-text',
  A: 'text-accent-text',
  B: 'text-info',
  C: 'text-warn',
  D: 'text-dim',
  Unlisted: 'text-faint',
}
