// The one automatic "fit the map to its data" step, shared by FlowMapPanel and ZoneMapPanel.
import type { BoundsTuple } from '@/panels/mapBounds'
import type { EffectiveView } from '@/panels/resetViewControl'

/** The part of maplibregl.Map this needs. */
export interface FittableMap {
  resize(): unknown
  fitBounds(bounds: BoundsTuple, options: { padding: number; maxZoom: number; duration: number }): unknown
  once(type: 'moveend', listener: () => void): unknown
  getCenter(): { lng: number; lat: number }
  getZoom(): number
}

/**
 * Fits the camera to `bounds` and reports where it landed (for the reset-view button).
 *
 * resize() comes first: a map created before its container was laid out still has MapLibre's 400x300 default canvas until
 * its resize observer fires, and a fit computed for that size lands zoomed out and far off centre. resize() also fires its
 * own 'moveend', so the listener is added after it.
 *
 * The landed view is read after the animation, not predicted with cameraForBounds(), which can disagree with fitBounds().
 */
export function fitToBounds(map: FittableMap, bounds: BoundsTuple, onLanded: (view: EffectiveView) => void): void {
  map.resize()
  map.fitBounds(bounds, { padding: 60, maxZoom: 11, duration: 800 })
  map.once('moveend', () => {
    const c = map.getCenter()
    onLanded({ center: [c.lng, c.lat], zoom: map.getZoom() })
  })
}
