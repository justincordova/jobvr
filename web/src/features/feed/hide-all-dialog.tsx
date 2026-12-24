import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useToast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { api, queryKeys, unwrap } from '@/lib/api'
import type { Job } from '@/lib/types'
import { JOB_UNDO_SCOPE } from './use-job-actions'

const UNDO_MS = 15_000
const count = (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'}`

/** Hides every job given, with one question first and an Undo after. */
export function HideAllDialog({
  jobs,
  filtered,
  open,
  onOpenChange,
}: {
  jobs: readonly Job[]
  /** Filters or a search are on, so these aren't all the open jobs. */
  filtered: boolean
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const hide = useMutation({
    mutationFn: (json: { ids: string[]; hidden: boolean }) =>
      unwrap(api.api.jobs.hide.$post({ json })),
    onSuccess: ({ ids }, { hidden }) => {
      void qc.invalidateQueries({ queryKey: queryKeys.allJobs })
      if (!hidden) return
      onOpenChange(false)
      toast(`Hid ${count(jobs.length)}`, {
        action: { label: 'Undo', onClick: () => hide.mutate({ ids, hidden: false }) },
        scope: JOB_UNDO_SCOPE,
        duration: UNDO_MS,
      })
    },
    onError: (err) => toast.error(err.message),
  })
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title={`Hide ${count(jobs.length)}?`}
        description={`${
          filtered ? 'Only the jobs matching your filters.' : 'Every job listed here.'
        } Saved jobs stay, and new jobs still show up.`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            pending={hide.isPending}
            // Reposts folded into a row go with it
            onClick={() =>
              hide.mutate({ ids: jobs.flatMap((j) => [j.id, ...j.duplicateIds]), hidden: true })
            }
          >
            Hide all
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
