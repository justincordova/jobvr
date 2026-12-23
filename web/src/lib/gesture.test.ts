import { describe, expect, it } from 'vitest'
import { releaseDirection, rubberBand, trackVelocity } from './gesture'

describe('releaseDirection', () => {
  it('carries through past the threshold, either way', () => {
    expect(releaseDirection(130, 0, 120)).toBe(1)
    expect(releaseDirection(-130, 0, 120)).toBe(-1)
  })

  it('falls back when short and slow', () => {
    expect(releaseDirection(60, 0.1, 120)).toBe(0)
    expect(releaseDirection(0, 0, 120)).toBe(0)
  })

  it('carries a short flick through, but not a twitch', () => {
    expect(releaseDirection(40, 0.9, 120)).toBe(1)
    expect(releaseDirection(10, 0.9, 120)).toBe(0)
  })

  it('falls back when thrown the other way at the end', () => {
    expect(releaseDirection(200, -0.9, 120)).toBe(0)
  })
})

describe('trackVelocity', () => {
  it('reads px per ms over the last stretch', () => {
    const v = trackVelocity()
    v.add(0, 0)
    v.add(10, 200)
    v.add(50, 240)
    expect(v.read(240)).toBe(1)
  })

  it('is still after a pause', () => {
    const v = trackVelocity()
    v.add(0, 0)
    v.add(50, 40)
    expect(v.read(400)).toBe(0)
  })
})

it('rubberBand gives less the further it goes', () => {
  expect(rubberBand(100)).toBeLessThan(30)
  expect(rubberBand(-100)).toBeGreaterThan(-30)
})
