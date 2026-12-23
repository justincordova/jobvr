import { describe, expect, it } from 'vitest'
import {
  countsAsVisit,
  forgetSearches,
  isBlankSearch,
  parseFeedSearch,
  recallSearch,
  rememberSearch,
  searchFor,
  toJobQuery,
} from './search'

describe('feed search params', () => {
  it('validates and normalizes, dropping the old place, source and company filters', () => {
    expect(
      parseFeedSearch({ view: 'saved', age: 'nope', tier: ['B', 'X'], location: 'NYC,PA' }),
    ).toEqual({
      view: 'saved',
      age: undefined,
      tier: ['B'],
      sort: undefined,
      q: undefined,
    })
    expect(parseFeedSearch({ age: '1w' }).age).toBe('1w')
  })

  it('reads the old tier names in links and remembered filters', () => {
    expect(parseFeedSearch({ tier: 'Mid,Startup,B' }).tier).toEqual(['B', 'C'])
  })

  it('builds a compact API query', () => {
    expect(toJobQuery({ age: '1h', tier: ['B', 'C'] })).toEqual({
      age: '1h',
      tier: 'B,C',
    })
    expect(toJobQuery({ tier: [] })).toEqual({})
  })

  it('keeps the feed at a plain URL and gives Applied no order', () => {
    expect(searchFor('feed', { view: 'feed', tier: ['B'] })).toEqual({ tier: ['B'] })
    expect(searchFor('applied', { sort: 'oldest', q: 'stripe' })).toEqual({
      view: 'applied',
      q: 'stripe',
    })
  })

  it('keeps filters per view, so the feed’s tiers never narrow Applied', () => {
    localStorage.clear()
    forgetSearches()
    rememberSearch('feed', { tier: ['B', 'C'], q: 'backend' })
    expect(recallSearch('applied')).toEqual({ view: 'applied' })
    expect(recallSearch('saved')).toEqual({ view: 'saved' })
    rememberSearch('saved', { view: 'saved', age: '3d' })
    expect(recallSearch('feed')).toEqual({ tier: ['B', 'C'], q: 'backend' })
    expect(recallSearch('saved')).toEqual({ age: '3d', view: 'saved' })
  })

  it('keeps filters across a reload, without the text search', () => {
    localStorage.clear()
    forgetSearches()
    rememberSearch('feed', { tier: ['B', 'C', 'D', 'Unlisted'], q: 'backend' })
    forgetSearches()
    expect(recallSearch('feed')).toEqual({ tier: ['B', 'C', 'D', 'Unlisted'] })
    localStorage.setItem('jobvr.filters', 'not json')
    forgetSearches()
    expect(recallSearch('feed')).toEqual({})
  })

  it('keeps only the oldest-first order, so old links and remembered orders open newest first', () => {
    expect(parseFeedSearch({ sort: 'best' }).sort).toBeUndefined()
    expect(parseFeedSearch({ sort: 'newest' }).sort).toBeUndefined()
    expect(parseFeedSearch({ view: 'saved', sort: 'oldest' }).sort).toBe('oldest')
    expect(parseFeedSearch({ view: 'applied', sort: 'oldest' }).sort).toBeUndefined()
  })

  it('counts the feed as a visit whatever its remembered filters, but not a search', () => {
    expect(countsAsVisit({})).toBe(true)
    expect(countsAsVisit({ age: '1w', tier: ['B'], sort: 'oldest' })).toBe(true)
    expect(countsAsVisit({ q: 'stripe' })).toBe(false)
    expect(countsAsVisit({ view: 'saved' })).toBe(false)
  })

  it('treats a search with only a view as blank', () => {
    expect(isBlankSearch({ view: 'saved' })).toBe(true)
    expect(isBlankSearch({ tier: [] })).toBe(true)
    expect(isBlankSearch({ tier: ['B'] })).toBe(false)
    expect(isBlankSearch({ age: '3d' })).toBe(false)
  })
})
