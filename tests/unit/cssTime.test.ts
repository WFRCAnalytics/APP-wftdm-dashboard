import { describe, expect, it } from 'vitest'

import { cssTime } from '@/lib/cssTime'

describe('cssTime', () => {
  it('reads milliseconds and seconds, including the minified form the production build writes', () => {
    expect(cssTime('700ms', 0)).toBe(700)
    expect(cssTime('.7s', 0)).toBe(700)
    expect(cssTime(' 0.6s ', 0)).toBe(600)
    expect(cssTime('.22s', 0)).toBe(220)
  })

  it('falls back when the value is missing or not a time', () => {
    expect(cssTime('', 600)).toBe(600)
    expect(cssTime('fast', 600)).toBe(600)
    expect(cssTime('700', 600)).toBe(600)
  })
})
