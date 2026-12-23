import { CompanyMark } from '@/components/company-mark'
import { JobTitle } from '@/features/feed/job-title'
import type { Job } from '@/lib/types'

/** A short list in a side card: who, what, and one thing about when. */
export function JobLines({
  jobs,
  when,
  onDetails,
}: {
  jobs: Job[]
  when: (job: Job) => { text: string; label: string }
  onDetails: (job: Job) => void
}) {
  return (
    <ul className="-my-1.5">
      {jobs.map((job) => {
        const { text, label } = when(job)
        return (
          <li key={job.id} className="relative flex items-center gap-3 py-1.5">
            <CompanyMark name={job.companyName} className="size-8 text-sm" />
            <div className="min-w-0 flex-1 text-sm">
              <JobTitle
                job={job}
                onDetails={onDetails}
                className="block text-sm [&>span]:block [&>span]:truncate"
              />
              <p className="truncate text-xs text-dim">{job.companyName}</p>
            </div>
            <span title={label} className="shrink-0 text-xs text-faint">
              {text}
            </span>
          </li>
        )
      })}
    </ul>
  )
}
