import { useSyncExternalStore } from 'react'
import { getMapRamp, subscribe, type MapRamp } from '@/state/mapRampState'

export function useMapRamp(): MapRamp {
  return useSyncExternalStore(subscribe, getMapRamp)
}
