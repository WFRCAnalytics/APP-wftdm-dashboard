import { describe, expect, it } from 'vitest'
import { darkBasemap } from '@/charts/lib/mapTone'

describe('darkBasemap', () => {
  it('follows the basemap, not the app theme', () => {
    expect(darkBasemap('openfreemap-positron', true)).toBe(false)
    expect(darkBasemap('carto-dark-matter', false)).toBe(true)
    expect(darkBasemap('ugrc-vector-dark', false)).toBe(true)
  })
  it('follows the app theme when no basemap is drawn', () => {
    expect(darkBasemap('blank', true)).toBe(true)
    expect(darkBasemap(undefined, false)).toBe(false)
  })
})
