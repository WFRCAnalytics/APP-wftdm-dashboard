// The colour ramp of the transit maps and flow lines, and whether it is reversed: the viewer's pick for this session over the
// deployment's `maps.ramp` / `maps.reverse` over the built-in default. In memory only (constitution Principle VI).
import { DEFAULT_MAP_RAMP, MAP_RAMP_IDS, type MapRampId } from '@/config/mapRamps'

export interface MapRamp {
  id: MapRampId
  reverse: boolean
}

const BUILT_IN: MapRamp = { id: DEFAULT_MAP_RAMP, reverse: false }
let site: MapRamp = BUILT_IN
let viewer: Partial<MapRamp> = {}
let current: MapRamp = BUILT_IN
const subscribers = new Set<() => void>()

function update(): void {
  current = { ...site, ...viewer }
  for (const fn of subscribers) fn()
}

export function subscribe(fn: () => void): () => void {
  subscribers.add(fn)
  return () => subscribers.delete(fn)
}

/** A stable object until something changes, so React can subscribe to it. */
export const getMapRamp = (): MapRamp => current

/** The deployment's default, set once at boot; an unknown id leaves the built-in one. */
export function setSiteMapRamp(id: string | undefined, reverse?: boolean): void {
  site = { id: MAP_RAMP_IDS.find((r) => r === id) ?? DEFAULT_MAP_RAMP, reverse: reverse ?? false }
  update()
}

export function setMapRamp(pick: Partial<MapRamp>): void {
  viewer = { ...viewer, ...pick }
  update()
}

export function resetMapRamp(): void {
  viewer = {}
  update()
}
