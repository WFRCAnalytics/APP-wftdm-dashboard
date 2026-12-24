import { useSyncExternalStore } from 'react'
import { getMapOpacity, subscribe, type MapLayerKind } from '@/state/mapOpacityState'

export function useMapOpacity(kind: MapLayerKind): number {
  return useSyncExternalStore(subscribe, () => getMapOpacity(kind))
}
