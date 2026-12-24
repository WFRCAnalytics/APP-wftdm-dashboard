import { describe, expect, it } from 'vitest'
import { fitToBounds } from '@/panels/mapAutoFit'

describe('fitToBounds', () => {
  it('re-measures the container before fitting, then reports the landed view', () => {
    const calls: string[] = []
    let landed: (() => void) | undefined
    const views: unknown[] = []
    fitToBounds(
      {
        resize: () => calls.push('resize'),
        fitBounds: () => calls.push('fitBounds'),
        once: (_type, listener) => {
          calls.push('once')
          landed = listener
        },
        getCenter: () => ({ lng: -111.9, lat: 40.7 }),
        getZoom: () => 10,
      },
      [-112, 40, -111, 41],
      (view) => views.push(view),
    )
    expect(calls).toEqual(['resize', 'fitBounds', 'once'])
    landed?.()
    expect(views).toEqual([{ center: [-111.9, 40.7], zoom: 10 }])
  })
})
