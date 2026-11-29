import { describe, expect, it, vi } from 'vitest'
import { toast } from './toast'

describe('toast.undoLatest', () => {
  it('only presses Undo on a toast in its scope', () => {
    const undoJob = vi.fn()
    const undoRemove = vi.fn()
    toast.undoable('Saved for later', { undo: undoJob, scope: 'jobs' })
    toast.undoable('Removed Acme', { undo: undoRemove })

    expect(toast.undoLatest('jobs')).toBe(true)
    expect(undoJob).toHaveBeenCalledOnce()
    expect(undoRemove).not.toHaveBeenCalled()
    // That toast closed; the company removal is left for its own Undo button
    expect(toast.undoLatest('jobs')).toBe(false)
    expect(undoRemove).not.toHaveBeenCalled()
  })
})
