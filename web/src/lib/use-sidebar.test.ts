import { act, fireEvent, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSidebar } from './use-sidebar'

const shown = () => document.documentElement.dataset.sidebar

describe('useSidebar', () => {
  beforeEach(() => localStorage.clear())

  it('folds, tells the stylesheet, and is still folded next time', () => {
    const first = renderHook(() => useSidebar())
    expect(first.result.current.mini).toBe(false)
    act(() => first.result.current.toggle())
    expect(shown()).toBe('mini')
    first.unmount()

    const next = renderHook(() => useSidebar())
    expect(next.result.current.mini).toBe(true)
    act(() => next.result.current.toggle())
    expect(shown()).toBeUndefined()
  })

  it('toggles on [, but not while typing', () => {
    const { result } = renderHook(() => useSidebar())
    fireEvent.keyDown(document.body, { key: '[' })
    expect(result.current.mini).toBe(true)

    const input = document.body.appendChild(document.createElement('input'))
    fireEvent.keyDown(input, { key: '[' })
    expect(result.current.mini).toBe(true)
    input.remove()
  })
})
