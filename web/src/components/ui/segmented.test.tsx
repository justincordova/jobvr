import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { Segmented } from './segmented'

// The thumb is measured; jsdom has no ResizeObserver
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

const OPTIONS = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
  { id: 'c', label: 'C' },
]

function Picker() {
  const [value, setValue] = useState('a')
  return <Segmented label="Pick" value={value} options={OPTIONS} onChange={setValue} />
}

const checked = () => screen.getByRole('radio', { checked: true }).textContent

describe('Segmented', () => {
  it('moves with every arrow key, wrapping, and jumps with Home and End', async () => {
    render(<Picker />)
    const user = userEvent.setup()
    screen.getByRole('radio', { name: 'A' }).focus()

    await user.keyboard('{ArrowDown}')
    expect(checked()).toBe('B')
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'B' }))
    await user.keyboard('{ArrowRight}{ArrowDown}')
    expect(checked()).toBe('A')
    await user.keyboard('{ArrowUp}')
    expect(checked()).toBe('C')
    await user.keyboard('{ArrowLeft}')
    expect(checked()).toBe('B')
    await user.keyboard('{Home}')
    expect(checked()).toBe('A')
    await user.keyboard('{End}')
    expect(checked()).toBe('C')
  })
})
