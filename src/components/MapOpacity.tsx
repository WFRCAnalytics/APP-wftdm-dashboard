// The opacity row at the foot of a map legend: the app's ordinary value slider (as for Text size), label left, value right.
// Left out of exported images (data-export-skip).
import { Slider } from '@/components/ui/slider'
import { useMapOpacity } from '@/hooks/useMapOpacity'
import { OPACITY_MIN, setMapOpacity, type MapLayerKind } from '@/state/mapOpacityState'

export function MapOpacity({ layer }: { layer: MapLayerKind }) {
  const value = useMapOpacity(layer)
  return (
    <div className="mt-1.5 flex items-center gap-2 border-t border-border/70 pt-1.5 text-caption text-muted-foreground" data-export-skip data-testid="map-opacity">
      <span>Opacity</span>
      <Slider aria-label="Layer opacity" className="h-4 min-w-16 flex-1" min={OPACITY_MIN} max={100} step={5} value={[value]} onValueChange={([v]) => setMapOpacity(layer, v)} />
      <span className="w-8 text-right tabular-nums">{value}%</span>
    </div>
  )
}
