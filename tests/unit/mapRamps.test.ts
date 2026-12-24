import { describe, expect, it } from 'vitest'
import { oklab, parseColor, rampFor, shareClass, shareClasses, shareColor, shareKey } from '@/charts/lib/mapRamps'
import { toggleClass } from '@/charts/lib/mapChrome'
import { MAP_RAMP_IDS } from '@/config/mapRamps'

const colors = ['a', 'b', 'c', 'd', 'e']

describe('share classes', () => {
  it('splits the zones with transit into equal counts, zero apart', () => {
    const c = shareClasses([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    ;[2.8, 4.6, 6.4, 8.2].forEach((v, i) => expect(c.breaks[i]).toBeCloseTo(v))
    expect(c.top).toBe(10)
    expect(shareColor(0, c, colors, 'z')).toBe('z')
    expect(shareColor(1, c, colors, 'z')).toBe('a')
    expect(shareColor(10, c, colors, 'z')).toBe('e')
  })
  it('steps evenly to a fixed top and says so in the key', () => {
    const c = shareClasses([1, 2], 14)
    ;[2.8, 5.6, 8.4, 11.2].forEach((v, i) => expect(c.breaks[i]).toBeCloseTo(v))
    expect(shareKey(c, colors, 'z').labels.at(-1)).toBe('14%+')
  })
  it('numbers the classes, a break belonging to the class below it', () => {
    const c = shareClasses([1, 2], 10)
    expect([0, 1, 2, 2.1, 10, 40].map((v) => shareClass(v, c))).toEqual([0, 1, 1, 2, 5, 5])
    expect(shareKey(c, colors, 'z').colors).toEqual(['z', ...colors])
  })
  it('toggles a class, and never hides them all', () => {
    const off = new Set<number>()
    toggleClass(off, 1, 3)
    toggleClass(off, 0, 3)
    expect([...off].sort()).toEqual([0, 1])
    toggleClass(off, 1, 3)
    expect([...off]).toEqual([0])
    toggleClass(off, 1, 3)
    toggleClass(off, 2, 3)
    expect(off.size).toBe(0)
  })
  it('survives a region with no transit at all', () => {
    expect(shareClasses([0, 0]).top).toBe(1)
  })
})

describe('rampFor', () => {
  const light = { land: '#f2f3f0', water: '#c2c8ca' }
  const dark = { land: '#0c0c0c', water: '#1b1b1d' }
  const L = (c: string) => oklab(parseColor(c))[0]

  it('runs every ramp from pale to dark on a light basemap and from dim to bright on a dark one', () => {
    for (const id of MAP_RAMP_IDS) {
      const [a, b] = [rampFor(id, 'light', light), rampFor(id, 'dark', dark)]
      expect(a).toHaveLength(5)
      expect(L(a[0]), id).toBeGreaterThan(L(a[4]))
      expect(L(b[0]), id).toBeLessThan(L(b[4]))
    }
  })
  it('keeps the low end clear of the basemap, and reverses after that cut', () => {
    const a = rampFor('blues', 'light', light)
    expect(Math.abs(L(a[0]) - L(light.land))).toBeGreaterThan(0.08)
    expect(rampFor('blues', 'light', light, 10, true)).toEqual([...a].reverse())
  })
})
