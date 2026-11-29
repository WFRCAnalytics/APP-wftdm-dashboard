import { describe, expect, it } from 'vitest'

import { enterModeForMark, pathTween } from '@/charts/lib/motion'

// charts/lib/motion.ts: the pure parts of chart motion (path interpolation and the Explore entrance table). The animations
// themselves are checked in a browser (tests/integration/layoutChartMotion.spec.ts).
describe('pathTween', () => {
  it('moves every point of a line from the old path to the new one', () => {
    const tw = pathTween('M0,10L10,20L20,30', 'M0,0L10,40L20,10')!
    expect(tw(0)).toBe('M0,10L10,20L20,30')
    expect(tw(0.5)).toBe('M0,5L10,30L20,20')
    expect(tw(1)).toBe('M0,0L10,40L20,10')
  })

  it('keeps an arc flag a flag: it switches to the new value, never a fraction', () => {
    const tw = pathTween('M0,0A10,10,0,0,1,10,0Z', 'M0,0A10,10,0,1,1,20,0Z')!
    expect(tw(0.5)).toBe('M0,0A10,10,0,1,1,15,0Z')
  })

  it('declines paths that do not have the same commands (a line that gained points fades in instead)', () => {
    expect(pathTween('M0,0L1,1', 'M0,0L1,1L2,2')).toBeNull()
    expect(pathTween('M0,0L1,1', 'M0,0C1,1,2,2,3,3')).toBeNull()
  })

  it('tweens a polygon points list', () => {
    expect(pathTween('0,0 10,0 10,10', '0,0 20,0 20,20')!(0.5)).toBe('0,0 15,0 15,15')
  })
})

describe('enterModeForMark', () => {
  it('gives every Explore mark an entrance congruent with its geometry', () => {
    expect(enterModeForMark('bar')).toBe('bars')
    expect(enterModeForMark('line')).toBe('draw')
    expect(enterModeForMark('scatter')).toBe('pop')
    expect(enterModeForMark('heatmap')).toBe('cells')
    expect(enterModeForMark('pie')).toBe('radial')
    expect(enterModeForMark('sankey')).toBe('flow')
  })
})
