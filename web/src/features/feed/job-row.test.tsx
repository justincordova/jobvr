import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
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
  stage: null,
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
        sourceLabel={(id) => (id === 'greenhouse' ? 'Greenhouse' : id)}
        onState={onState}
        busy={false}
      />
    </ul>,
  )
  return { onState, unmount }
}

describe('JobRow', () => {
  it('shows age, salary, tier, sources, and the entry-level badge', () => {
    renderRow(job(), true)
    expect(screen.getByText('2h')).toBeInTheDocument()
    expect(screen.getByText('NEW')).toBeInTheDocument()
    expect(screen.getByText('$120k–$150k')).toBeInTheDocument()
    expect(screen.getByText('C')).toBeInTheDocument()
    expect(screen.getByText('Greenhouse · simplify')).toBeInTheDocument()
    expect(screen.getByText('Entry level')).toBeInTheDocument()
    expect(screen.queryByText(/yrs/)).not.toBeInTheDocument()
  })

  it('on a phone, puts the age by the title and the actions on the badge line', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      renderRow(job())
      const age = screen.getByText('2h')
      expect(screen.getByRole('link').parentElement).toContainElement(age)
      expect(screen.getByText('Entry level').parentElement).toContainElement(
        screen.getByRole('button', { name: /^Applied:/ }),
      )
      expect(screen.queryByText('Greenhouse · simplify')).not.toBeInTheDocument()
    } finally {
      vi.unstubAllGlobals()
    }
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
    expect(screen.getByText('· 3 postings')).toBeInTheDocument()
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

  it('sets an applied job’s stage from its badge', async () => {
    const user = userEvent.setup()
    const onStage = vi.fn()
    render(
      <ul>
        <JobRow
          job={job({ state: 'applied', appliedAt: new Date().toISOString(), stage: null })}
          highlighted={false}
          sourceLabel={(id) => id}
          onState={vi.fn()}
          onStage={onStage}
          busy={false}
        />
      </ul>,
    )
    await user.click(screen.getByRole('button', { name: 'Application status: Waiting' }))
    await user.click(await screen.findByRole('menuitemradio', { name: 'Interviewing' }))
    expect(onStage).toHaveBeenCalledWith(expect.objectContaining({ id: 'gh:1' }), 'interviewing')
    // One choice: the menu closes
    await waitFor(() =>
      expect(screen.queryByRole('menuitemradio', { name: 'Interviewing' })).not.toBeInTheDocument(),
    )
  })

  it('keeps a busy row’s buttons focusable but inert', async () => {
    const user = userEvent.setup()
    const onState = vi.fn()
    render(
      <ul>
        <JobRow job={job()} highlighted={false} sourceLabel={(id) => id} onState={onState} busy />
      </ul>,
    )
    const save = screen.getByRole('button', { name: /^Save:/ })
    save.focus()
    await user.keyboard('{Enter}')
    expect(onState).not.toHaveBeenCalled()
    expect(save).toHaveFocus()
    expect(save).toHaveAttribute('aria-disabled', 'true')
  })

  it('flags an application still waiting after three weeks, not one with an answer', () => {
    const old = new Date(Date.now() - 22 * 86_400_000).toISOString()
    const { unmount } = renderRow(job({ state: 'applied', appliedAt: old, stage: null }))
    expect(screen.getByText('No reply in 3+ weeks')).toBeInTheDocument()
    unmount()
    renderRow(job({ state: 'applied', appliedAt: old, stage: 'rejected' }))
    expect(screen.queryByText('No reply in 3+ weeks')).not.toBeInTheDocument()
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
