import { describe, expect, it } from 'vitest'
import { flowColorAt } from '@/panels/flowColors'

const lum = (css: string) => {
  const [r, g, b] = css.match(/[\d.]+/g)!.map(Number)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

describe('flowColors', () => {
  it('runs from the first ramp colour for a small flow to the last for the largest', () => {
    const colorAt = flowColorAt(1000, ['#ffeecc', '#884488', '#000004'], false)
    expect(lum(colorAt(10))).toBeGreaterThan(lum(colorAt(1000)))
  })
})
