import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Job } from '@/lib/types'
import { JobRow } from './job-row'

const job = (extra: Partial<Job> = {}): Job => ({
  id: 'gh:1',
  title: 'Software Engineer, New Grad',
  companyId: null,
  companyName: 'Acme',
  tier: 'C',
  locations: ['New York, NY'],
  url: 'https://boards.greenhouse.io/acme/jobs/1',
  primarySource: 'greenhouse',
  firstSeenAt: new Date().toISOString(),
  effectiveAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  salaryMinUsd: 120000,
  salaryMaxUsd: 150000,
  state: 'new',
  appliedAt: null,
  baseline: false,
  closedAt: null,
  isNew: false,
  entryLevel: true,
  matchedLocations: ['New York, NY'],
  duplicateIds: [],
  score: 0,
  sources: [
    { source: 'greenhouse', url: '', title: '', category: null, removedAt: null, requiredYears: 0 },
    {
      source: 'simplify',
      url: '',
      title: '',
      category: 'Software',
      removedAt: null,
      requiredYears: null,
    },
  ],
  ...extra,
})

const renderRow = (j: Job, highlighted = false) => {
  const onState = vi.fn()
  const { unmount } = render(
    <ul>
      <JobRow
        job={j}
        highlighted={highlighted}

        onState={onState}
        busy={false}
      />
    </ul>,
  )
  return { onState, unmount }
}

describe('JobRow', () => {
  it('makes a job from the last day stand out, unless it is dealt with or closed', () => {
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString()
    const tagged = (over: Partial<Job>, age: string) => {
      const { unmount } = renderRow(job(over))
      const found = screen.getByText(age).classList.contains('bg-go')
      unmount()
      return found
    }
    expect(tagged({ effectiveAt: ago(23) }, '23h')).toBe(true)
    expect(tagged({ effectiveAt: ago(25) }, '1d')).toBe(false)
    expect(tagged({ effectiveAt: ago(2), state: 'applied' }, '2h')).toBe(false)
    expect(tagged({ effectiveAt: ago(2), closedAt: ago(1) }, '2h')).toBe(false)
  })

  it('shows age, salary, tier, and the entry-level badge', () => {
    renderRow(job(), true)
    expect(screen.getByText('2h')).toBeInTheDocument()
    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.getByText('$120k–$150k')).toBeInTheDocument()
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.getByText('Entry level')).toBeInTheDocument()
    expect(screen.queryByText(/yrs/)).not.toBeInTheDocument()
  })

  describe('on a phone', () => {
    beforeEach(() => {
      vi.stubGlobal('matchMedia', (query: string) => ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }))
      Element.prototype.setPointerCapture = vi.fn()
      // jsdom lays nothing out, and a 0 px row would act on any distance
      vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(360)
    })
    afterEach(() => {
      vi.unstubAllGlobals()
      vi.restoreAllMocks()
      vi.useRealTimers()
    })

    const renderPhoneRow = () => {
      const onState = vi.fn()
      const onDetails = vi.fn()
      const { unmount } = render(
        <ul>
          <JobRow
            job={job()}
            highlighted={false}

            onState={onState}
            onDetails={onDetails}
            busy={false}
          />
        </ul>,
      )
      const title = screen.getByRole('button', { name: 'Software Engineer, New Grad' })
      return { onState, onDetails, title, unmount }
    }

    const drag = (el: HTMLElement, dx: number, dy = 0) => {
      const fire = (type: string, x: number, y: number, at: number) => {
        const e = new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
        Object.defineProperty(e, 'timeStamp', { value: at })
        fireEvent(el, Object.assign(e, { pointerId: 1, pointerType: 'touch', isPrimary: true }))
      }
      fire('pointerdown', 180, 200, 0)
      fire('pointermove', 180 + Math.sign(dx) * 10, 200 + dy / 4, 100)
      fire('pointermove', 180 + dx, 200 + dy, 600)
      // Held still before letting go, so distance decides and not speed
      fire('pointerup', 180 + dx, 200 + dy, 1000)
    }

    it('opens the details when tapped, with no other buttons in the way', async () => {
      const { onDetails, title } = renderPhoneRow()
      expect(screen.getAllByRole('button')).toEqual([title])
      await userEvent.click(title)
      expect(onDetails).toHaveBeenCalledWith(expect.objectContaining({ id: 'gh:1' }))
    })

    it('saves on a swipe right, without opening the job', () => {
      const { onState, onDetails, title } = renderPhoneRow()
      drag(title, 150)
      fireEvent.click(title)
      expect(onState).toHaveBeenCalledWith(expect.anything(), 'saved')
      expect(onDetails).not.toHaveBeenCalled()
    })

    it('hides on a swipe left once the row is off the screen', () => {
      vi.useFakeTimers()
      const { onState, title } = renderPhoneRow()
      drag(title, -150)
      expect(onState).not.toHaveBeenCalled()
      vi.advanceTimersByTime(250)
      expect(onState).toHaveBeenCalledWith(expect.anything(), 'hidden')
    })

    it('still hides when the page is left while the row slides away', () => {
      vi.useFakeTimers()
      const { onState, title, unmount } = renderPhoneRow()
      drag(title, -150)
      unmount()
      vi.advanceTimersByTime(1000)
      expect(onState).toHaveBeenCalledExactlyOnceWith(expect.anything(), 'hidden')
    })

    it('does nothing for a short drag or a scroll', () => {
      const { onState, title } = renderPhoneRow()
      drag(title, 50)
      drag(title, 60, 300)
      expect(onState).not.toHaveBeenCalled()
    })
  })

  it('leads with the matching location and skips the Unlisted tier', () => {
    renderRow(
      job({
        tier: 'Unlisted',
        locations: ['Farmington Hills, MI', 'King of Prussia, PA', 'Houston, TX'],
        matchedLocations: ['King of Prussia, PA'],
      }),
    )
    expect(screen.queryByText('Unlisted')).not.toBeInTheDocument()
    // Phone line shows one place, the desktop column two
    expect(screen.getByText('King of Prussia, PA +2')).toBeInTheDocument()
    expect(screen.getByText('King of Prussia, PA · Farmington Hills, MI +1')).toBeInTheDocument()
  })

  it('drops a trailing United States from places', () => {
    renderRow(
      job({
        locations: ['Parsippany, NJ, United States'],
        matchedLocations: ['Parsippany, NJ, United States'],
      }),
    )
    expect(screen.getAllByText('Parsippany, NJ')).toHaveLength(2)
  })

  it('splits places packed into one string', () => {
    renderRow(
      job({
        locations: ['New York, NY | Austin, TX | King of Prussia, PA'],
        matchedLocations: ['New York, NY | Austin, TX | King of Prussia, PA'],
      }),
    )
    expect(screen.getByText('New York, NY · Austin, TX +1')).toBeInTheDocument()
  })

  it('notes reposts of the same role', () => {
    renderRow(job({ duplicateIds: ['gh:2', 'gh:3'] }))
    expect(screen.getByText('3 postings')).toBeInTheDocument()
  })

  it('shows the experience a description asks for', () => {
    const base = job()
    const [gh, sj] = base.sources
    if (!gh || !sj) throw new Error('fixture')
    renderRow({ ...base, sources: [{ ...gh, requiredYears: 2 }, sj] })
    expect(screen.getByText('2+ yrs')).toBeInTheDocument()
  })

  it('fires Applied, Save, and Hide', async () => {
    const user = userEvent.setup()
    const { onState } = renderRow(job())
    await user.click(screen.getByRole('button', { name: /^Applied:/ }))
    await user.click(screen.getByRole('button', { name: /^Save:/ }))
    await user.click(screen.getByRole('button', { name: /^Hide:/ }))
    expect(onState.mock.calls.map(([, state]) => state)).toEqual(['applied', 'saved', 'hidden'])
  })

  it('offers Unsave', async () => {
    const user = userEvent.setup()
    const saved = renderRow(job({ state: 'saved' }))
    await user.click(screen.getByRole('button', { name: /^Unsave:/ }))
    expect(saved.onState).toHaveBeenCalledWith(expect.objectContaining({ id: 'gh:1' }), 'new')
  })

  it('marks closed and applied jobs, and can unmark applied', async () => {
    const user = userEvent.setup()
    const { onState } = renderRow(
      job({
        state: 'applied',
        appliedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
        closedAt: new Date().toISOString(),
      }),
    )
    expect(screen.getByText('Closed')).toBeInTheDocument()
    expect(screen.getByText('Applied 3 d ago')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /^Not applied:/ }))
    expect(onState).toHaveBeenCalledWith(expect.objectContaining({ id: 'gh:1' }), 'new')
  })

  it('keeps a busy row’s buttons focusable but inert', async () => {
    const user = userEvent.setup()
    const onState = vi.fn()
    render(
      <ul>
        <JobRow job={job()} highlighted={false} onState={onState} busy />
      </ul>,
    )
    const save = screen.getByRole('button', { name: /^Save:/ })
    save.focus()
    await user.keyboard('{Enter}')
    expect(onState).not.toHaveBeenCalled()
    expect(save).toHaveFocus()
    expect(save).toHaveAttribute('aria-disabled', 'true')
  })

  it('names each action with its job, keeping the tooltip short', () => {
    renderRow(job())
    const save = screen.getByRole('button', { name: 'Save: Software Engineer, New Grad at Acme' })
    expect(save).toHaveAttribute('title', 'Save')
  })

  it('keeps a row with no usable link focusable', () => {
    renderRow(job({ url: 'mailto:jobs@acme.test' }))
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    const title = screen.getByText('Software Engineer, New Grad').closest('[data-row-title]')
    expect(title).toHaveAttribute('tabindex', '0')
  })
})
