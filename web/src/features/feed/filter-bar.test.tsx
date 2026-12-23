import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { FilterBar } from './filter-bar'

// The segmented controls measure their thumb; jsdom has no ResizeObserver
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

describe('FilterBar', () => {
  it('lists ages as All, Today, 1h, 3 days, 1 week', () => {
    render(<FilterBar search={{}} onChange={vi.fn()} />)
    const ages = within(screen.getByRole('radiogroup', { name: 'Age' })).getAllByRole('radio')
    expect(ages.map((a) => a.textContent)).toEqual(['All', 'Today', '1h', '3 days', '1 week'])
  })

  it('flips between newest and oldest first with one button', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<FilterBar search={{}} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Order: newest first' }))
    expect(onChange).toHaveBeenLastCalledWith({ sort: 'oldest' })
    rerender(<FilterBar search={{ sort: 'oldest' }} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Order: oldest first' }))
    expect(onChange).toHaveBeenLastCalledWith({ sort: undefined })
    rerender(<FilterBar search={{ view: 'applied' }} onChange={onChange} />)
    expect(screen.queryByRole('button', { name: /^Order/ })).toBeNull()
  })

  it('picks tiers from one menu, in tier order, and clears them', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<FilterBar search={{}} onChange={onChange} />)
    screen.getByRole('button', { name: 'Tiers: tracked tiers' }).focus()
    await userEvent.keyboard('{Enter}')
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Unlisted' }))
    expect(onChange).toHaveBeenLastCalledWith({ tier: ['Unlisted'] })

    rerender(<FilterBar search={{ tier: ['Unlisted'] }} onChange={onChange} />)
    // The menu stays open while picking
    await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'B tier' }))
    expect(onChange).toHaveBeenLastCalledWith({ tier: ['B', 'Unlisted'] })
    await userEvent.click(screen.getByRole('menuitem', { name: /Clear/ }))
    expect(onChange).toHaveBeenLastCalledWith({ tier: undefined })
  })

  it('selects every tier at once, and none again', async () => {
    const onChange = vi.fn()
    const { rerender } = render(<FilterBar search={{ tier: ['B'] }} onChange={onChange} />)
    screen.getByRole('button', { name: 'Tiers: B' }).focus()
    await userEvent.keyboard('{Enter}')
    await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Select all' }))
    const all = ['S', 'A', 'B', 'C', 'D', 'Unlisted'] as const
    expect(onChange).toHaveBeenLastCalledWith({ tier: all })

    rerender(<FilterBar search={{ tier: [...all] }} onChange={onChange} />)
    const item = screen.getByRole('menuitemcheckbox', { name: 'Select all' })
    expect(item).toBeChecked()
    await userEvent.click(item)
    expect(onChange).toHaveBeenLastCalledWith({ tier: undefined })
  })

  it('names the picked tiers on the button', () => {
    render(<FilterBar search={{ tier: ['B', 'C'] }} onChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Tiers: B, C' })).toBeInTheDocument()
  })

  it('keeps a trailing space when its own trimmed search lands in the URL', () => {
    const { rerender } = render(<FilterBar search={{}} onChange={vi.fn()} />)
    const box = screen.getByRole('searchbox')
    fireEvent.change(box, { target: { value: 'software ' } })
    rerender(<FilterBar search={{ q: 'software' }} onChange={vi.fn()} />)
    expect(box).toHaveValue('software ')
    // Changed elsewhere (Back): the box follows
    rerender(<FilterBar search={{ q: 'stripe' }} onChange={vi.fn()} />)
    expect(box).toHaveValue('stripe')
  })

  it('has no place, source or company filters', () => {
    render(<FilterBar search={{}} onChange={vi.fn()} />)
    expect(screen.queryByText('Location')).toBeNull()
    expect(screen.queryByText('Source')).toBeNull()
    expect(screen.queryByLabelText('Company')).toBeNull()
  })

  it('puts the filters behind one button on a phone, saying how many are on', async () => {
    const wide = window.matchMedia
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      const onChange = vi.fn()
      render(<FilterBar search={{ age: 'today', tier: ['S'] }} onChange={onChange} total={12} />)
      expect(screen.queryByRole('radiogroup', { name: 'Age' })).toBeNull()
      await userEvent.click(screen.getByRole('button', { name: 'Filters, 2 on' }))
      const tiers = await screen.findByRole('button', { name: 'Tiers: S' })
      tiers.focus()
      await userEvent.keyboard('{Enter}')
      await userEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'A tier' }))
      expect(onChange).toHaveBeenLastCalledWith({ tier: ['S', 'A'] })
      // The last one off means none picked, not an empty pick
      await userEvent.click(screen.getByRole('menuitemcheckbox', { name: 'S tier' }))
      expect(onChange).toHaveBeenLastCalledWith({ tier: undefined })
      await userEvent.keyboard('{Escape}')
      expect(await screen.findByRole('button', { name: 'Show 12 jobs' })).toBeInTheDocument()
    } finally {
      vi.stubGlobal('matchMedia', wide)
    }
  })

  it('drops a pending search when it unmounts', () => {
    vi.useFakeTimers()
    try {
      const onChange = vi.fn()
      const { unmount } = render(<FilterBar search={{}} onChange={onChange} />)
      fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'stripe' } })
      unmount()
      vi.advanceTimersByTime(500)
      expect(onChange).not.toHaveBeenCalled()
    } finally {
      vi.useRealTimers()
    }
  })
})
