// How opaque the map data layers are (percent), per kind of layer, as the viewer set it for this session. Unset means the
// layer's own default. In memory only (constitution Principle VI).
export type MapLayerKind = 'zones' | 'flows'

export const OPACITY_MIN = 20 // below this the palest classes are lost in the basemap
export const DEFAULT_OPACITY: Record<MapLayerKind, number> = { zones: 80, flows: 100 }

let viewer: Partial<Record<MapLayerKind, number>> = {}
const subscribers = new Set<() => void>()
const notify = () => subscribers.forEach((fn) => fn())

export function subscribe(fn: () => void): () => void {
  subscribers.add(fn)
  return () => subscribers.delete(fn)
}

/** The viewer's pick, or undefined when they made none. */
export const pickedMapOpacity = (kind: MapLayerKind): number | undefined => viewer[kind]
export const getMapOpacity = (kind: MapLayerKind): number => viewer[kind] ?? DEFAULT_OPACITY[kind]

export function setMapOpacity(kind: MapLayerKind, percent: number): void {
  viewer = { ...viewer, [kind]: Math.min(100, Math.max(OPACITY_MIN, percent)) }
  notify()
}

export function resetMapOpacity(): void {
  viewer = {}
  notify()
}
