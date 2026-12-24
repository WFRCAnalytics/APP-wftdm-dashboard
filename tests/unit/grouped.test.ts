import { describe, expect, it } from 'vitest'
import { grouped } from '@/charts/lib/format'
import { formatDelta } from '@/panels/compareMath'

describe('grouped', () => {
  it('separates thousands at fixed decimals, in values and changes', () => {
    expect(grouped(3385589, 0)).toBe('3,385,589')
    expect(grouped(3.79, 2)).toBe('3.79')
    expect(formatDelta(-12345, 'abs', { decimals: 0 })).toBe('−12,345')
  })
})
