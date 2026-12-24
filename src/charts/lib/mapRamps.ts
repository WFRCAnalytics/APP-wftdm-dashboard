// The map ramps' colours and classes. A published ramp (d3-scale-chromatic) is turned so its low end suits the basemap (pale
// on a light one, dim on a dark one), then that end is cut until it stands clear of the basemap's land and water: otherwise
// the lowest class disappears into the map.
import {
  interpolateBlues,
  interpolateBuPu,
  interpolateCividis,
  interpolateGnBu,
  interpolateGreens,
  interpolateGreys,
  interpolateInferno,
  interpolateMagma,
  interpolateOranges,
  interpolatePlasma,
  interpolatePuBuGn,
  interpolatePurples,
  interpolateReds,
  interpolateViridis,
  interpolateYlGn,
  interpolateYlGnBu,
  interpolateYlOrBr,
  interpolateYlOrRd,
} from 'd3-scale-chromatic'

import { quantileSorted, shareLabel } from '@/charts/lib/mapMath'
import type { MapRampId } from '@/config/mapRamps'
import { getMapRamp, type MapRamp } from '@/state/mapRampState'

const INTERPOLATORS: Record<MapRampId, (t: number) => string> = {
  viridis: interpolateViridis,
  magma: interpolateMagma,
  inferno: interpolateInferno,
  plasma: interpolatePlasma,
  cividis: interpolateCividis,
  ylgnbu: interpolateYlGnBu,
  ylorrd: interpolateYlOrRd,
  ylorbr: interpolateYlOrBr,
  ylgn: interpolateYlGn,
  gnbu: interpolateGnBu,
  bupu: interpolateBuPu,
  pubugn: interpolatePuBuGn,
  blues: interpolateBlues,
  greens: interpolateGreens,
  oranges: interpolateOranges,
  reds: interpolateReds,
  purples: interpolatePurples,
  greys: interpolateGreys,
}

export type Ground = 'light' | 'dark'

/** The default basemaps' land and water, which a ramp's low end has to stand clear of. */
export interface Surroundings {
  land: string
  water: string
}

/** OKLab distance (x100) a zone's low class keeps from land and water; thin flow lines need more than a filled zone. */
export const ZONE_GAP = 10
export const LINE_GAP = 18
const FILL_ALPHA = 0.85

type Rgb = [number, number, number]

/** "#rrggbb" or "rgb(r, g, b)" (both come out of d3-scale-chromatic). */
export function parseColor(css: string): Rgb {
  if (css.startsWith('#')) return [1, 3, 5].map((i) => parseInt(css.slice(i, i + 2), 16)) as Rgb
  return css.match(/[\d.]+/g)!.slice(0, 3).map(Number) as Rgb
}

const hex = (c: Rgb): string => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`

export function oklab(c: Rgb): Rgb {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

const distance = (a: Rgb, b: Rgb): number => {
  const [x, y] = [oklab(a), oklab(b)]
  return 100 * Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2])
}

/** Five colours of ramp `id`, low to high, for a basemap; `reverse` flips the order after the cut, so both ends stay clear. */
export function rampFor(id: MapRampId, ground: Ground, around: Surroundings, gap = ZONE_GAP, reverse = false): string[] {
  const f = INTERPOLATORS[id]
  const paleFirst = oklab(parseColor(f(0)))[0] > oklab(parseColor(f(1)))[0]
  const at = (t: number): Rgb => parseColor(f((ground === 'light') === paleFirst ? t : 1 - t))
  const [land, water] = [parseColor(around.land), parseColor(around.water)]
  const seen = (c: Rgb): Rgb => land.map((v, i) => v + (c[i] - v) * FILL_ALPHA) as Rgb
  let from = 0
  while (from < 0.5 && Math.min(distance(seen(at(from)), land), distance(seen(at(from)), water)) < gap) from += 0.01
  const colors = [0, 1, 2, 3, 4].map((i) => hex(at(from + ((1 - from) * i) / 4)))
  return reverse ? colors.reverse() : colors
}

const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()

export const surroundings = (ground: Ground): Surroundings => ({ land: token(`--map-land-${ground}`), water: token(`--map-water-${ground}`) })

/** The chosen ramp (or `pick`) for a basemap, read against the basemap colour tokens. */
export function rampColors(ground: Ground, pick: MapRamp = getMapRamp(), gap = ZONE_GAP): string[] {
  return rampFor(pick.id, ground, surroundings(ground), gap, pick.reverse)
}

/** The flat colour of a zone with a true zero: neutral, and not part of the ramp. */
export const zeroColor = (ground: Ground): string => token(`--map-zero-${ground}`)

export interface ShareClasses {
  /** Upper bounds of the first four classes. */
  breaks: number[]
  /** Upper bound of the fifth: the data's maximum, or the deployer's fixed top (higher values join the class). */
  top: number
  fixed: boolean
}

/**
 * Five classes over the zones that have any transit: equal counts by default, so a skewed region still reads; equal steps to
 * the deployer's `units.transit_share_max` when that is set.
 */
export function shareClasses(shares: readonly number[], fixedTop?: number): ShareClasses {
  if (fixedTop) return { breaks: [1, 2, 3, 4].map((i) => (fixedTop * i) / 5), top: fixedTop, fixed: true }
  const some = shares.filter((v) => Number.isFinite(v) && v > 0).sort((a, b) => a - b)
  if (some.length === 0) return { breaks: [0.2, 0.4, 0.6, 0.8], top: 1, fixed: false }
  return { breaks: [0.2, 0.4, 0.6, 0.8].map((p) => quantileSorted(some, p)), top: some[some.length - 1], fixed: false }
}

/** The class of one share (percent): 0 for zero, else 1 to 5, low to high. */
export function shareClass(v: number, classes: ShareClasses): number {
  return v > 0 ? 1 + classes.breaks.filter((b) => v > b).length : 0
}

/** The fill of one share (percent): the neutral for zero, else its class colour. */
export function shareColor(v: number, classes: ShareClasses, colors: readonly string[], zero: string): string {
  const k = shareClass(v, classes)
  return k === 0 ? zero : colors[k - 1]
}

/** The key's six classes (zero, then the five): each one's colour and the label under it, by class number. */
export function shareKey(classes: ShareClasses, colors: readonly string[], zero: string): { colors: string[]; labels: string[] } {
  const n = (v: number) => shareLabel(v, classes.top).slice(0, -1)
  const last = classes.fixed ? `${shareLabel(classes.top, classes.top)}+` : `≤${shareLabel(classes.top, classes.top)}`
  return { colors: [zero, ...colors], labels: ['none', ...classes.breaks.map((b) => `≤${n(b)}`), last] }
}
