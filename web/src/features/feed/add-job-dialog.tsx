import { useMutation, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { useToast } from '@/components/toast'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { api, queryKeys, unwrap } from '@/lib/api'
import { addedMessage } from './job-text'

type AddJob = typeof api.api.jobs.add.$post
type AddJobBody = Parameters<AddJob>[0]['json']

/** Paste a job's link to put it in Applied. Asks for the details only when its page can't be read. */
export function AddJobDialog({
  open,
  onOpenChange,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const toast = useToast()
  const qc = useQueryClient()
  const [error, setError] = useState<string | null>(null)
  const [byHand, setByHand] = useState(false)
  const change = (o: boolean) => {
    if (!o) {
      setError(null)
      setByHand(false)
    }
    onOpenChange(o)
  }
  const add = useMutation({
    mutationFn: (json: AddJobBody) => unwrap(api.api.jobs.add.$post({ json })),
    onSuccess: (res) => {
      if (res.outcome === 'needs_details' || !res.job) {
        setByHand(true)
        return
      }
      void qc.invalidateQueries({ queryKey: queryKeys.allJobs })
      void qc.invalidateQueries({ queryKey: queryKeys.postings })
      toast(addedMessage(res.outcome, res.job, res.earlierAppliedAt), {
        tone: res.outcome === 'already' ? 'info' : 'success',
        duration: 6000,
      })
      change(false)
    },
    onError: (err) => setError(err.message),
  })
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError(null)
    const form = new FormData(e.currentTarget)
    const text = (name: string) => String(form.get(name) ?? '').trim()
    add.mutate({
      url: text('url'),
      ...(byHand && {
        details: {
          companyName: text('company'),
          title: text('title'),
          location: text('location') || undefined,
        },
      }),
    })
  }
  return (
    <Dialog open={open} onOpenChange={change}>
      <DialogContent
        title="Add a job you applied to"
        description="Paste its Jobright link. It goes to Applied, dated today."
      >
        <form onSubmit={submit} className="space-y-4">
          <Input
            name="url"
            required
            autoFocus
            autoComplete="off"
            inputMode="url"
            aria-label="Job link"
            placeholder="https://jobright.ai/jobs/info/…"
            // The details typed below belong to this link
            readOnly={byHand}
          />
          {byHand && (
            <div className="animate-fade-in space-y-3">
              <p role="status" className="text-sm text-dim">
                Jobright didn’t let jobvr read this job. Fill it in to add it anyway.
              </p>
              <Input
                name="company"
                required
                autoFocus
                maxLength={200}
                autoComplete="off"
                aria-label="Company"
                placeholder="Company"
              />
              <Input
                name="title"
                required
                maxLength={300}
                autoComplete="off"
                aria-label="Job title"
                placeholder="Job title"
              />
              <Input
                name="location"
                maxLength={200}
                autoComplete="off"
                aria-label="Location (optional)"
                placeholder="Location (optional)"
              />
            </div>
          )}
          {error && (
            <p role="alert" className="animate-fade-in text-sm text-stop">
              {error}
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => change(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" pending={add.isPending}>
              Add
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
