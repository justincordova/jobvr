import { shortDate } from '@/lib/format'
import type { Job } from '@/lib/types'

const REMOTE_US = 'Remote - US'
/** "Parsippany, NJ, United States" → "Parsippany, NJ": the country only takes room in a US feed. */
const TRAILING_US = /,\s*(?:united states(?: of america)?|usa|us)\s*$/i

/** Matching places first ("King of Prussia, PA" before "Farmington Hills, MI"), then a count. */
export function placeSummary(job: Job, shown: number) {
  const rest = job.locations.filter((l) => !job.matchedLocations.includes(l))
  // "Remote - US" is added by the adapters for matching; redundant next to "Remote (US)"
  // Some lists pack several places into one string ("New York, NY | Austin, TX")
  const ordered = [
    ...new Set(
      [...job.matchedLocations, ...rest]
        .filter((l, _, all) => l !== REMOTE_US || !all.some((o) => o !== l && /remote/i.test(o)))
        .flatMap((l) => l.split(/\s*[;|]\s*/))
        .map((l) => l.replace(TRAILING_US, '').trim())
        .filter(Boolean),
    ),
  ]
  const extra = ordered.length - shown
  const places = ordered.slice(0, shown)
  return `${places.join(' · ')}${extra > 0 ? ` +${extra}` : ''}`
}

/** The most years of experience any of its descriptions asks for; 0 when none is named. */
export const yearsAsked = (job: Job) => Math.max(0, ...job.sources.map((s) => s.requiredYears ?? 0))

const hoursSince = (iso: string) => (Date.now() - new Date(iso).getTime()) / 3_600_000

/** Posted within a day and still there to apply to: the ones worth getting to first. */
export const isFresh = (job: Job) =>
  hoursSince(job.effectiveAt) < 24 &&
  job.closedAt === null &&
  (job.state === 'new' || job.state === 'saved')

/** Under three days reads bright, older fades. */
export const ageColor = (iso: string) => (hoursSince(iso) < 72 ? 'text-fg' : 'text-faint')

const ADDED = {
  added: 'Added to Applied',
  marked: 'Already in jobvr, now marked applied',
  already: 'Already in Applied',
} as const

/** What adding a job by link did, and whether you'd applied to the same title there before. */
export const addedMessage = (
  outcome: keyof typeof ADDED,
  job: Pick<Job, 'title' | 'companyName'>,
  earlierAppliedAt: string | null,
) =>
  `${ADDED[outcome]}: ${job.title} at ${job.companyName}${
    earlierAppliedAt
      ? `. You also applied to this title there on ${shortDate(earlierAppliedAt)}`
      : ''
  }`
