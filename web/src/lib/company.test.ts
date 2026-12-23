import { describe, expect, it } from 'vitest'
import { companyHue, companyInitial } from './company'

describe('company marks', () => {
  it('gives a company one colour, however its name is cased', () => {
    expect(companyHue('Jane Street')).toBe(companyHue(' JANE STREET '))
  })

  it('takes the first letter or digit', () => {
    expect(companyInitial('palantir')).toBe('P')
    expect(companyInitial('(ISC)²')).toBe('I')
    expect(companyInitial('1Password')).toBe('1')
    expect(companyInitial('字节跳动')).toBe('字')
    expect(companyInitial('…')).toBe('·')
  })
})
