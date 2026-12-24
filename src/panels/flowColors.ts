import { getColors, getColorsRGBA, getFlowColorScale, type Colors } from '@flowmap.gl/data'

// The flow map's own line colours, from flowmap.gl's own functions (the ones FlowmapLayer draws with), so the volume
// filter's ramp and bars are the colours of the lines.

/** The colour of a flow line of `magnitude`, on flowmap.gl's scale over [0, max] (the magnitudes it is drawing), with the
 * layer's own settings: the chosen ramp (low to high) and no fade, so a small flow keeps the ramp's first colour. */
export function flowColorAt(max: number, ramp: string[], darkMode: boolean): (magnitude: number) => string {
  const colors = getColorsRGBA(getColors(false, ramp, darkMode, false, false, 0, false) as Colors)
  const scale = getFlowColorScale(colors, [0, max], false)
  return (magnitude) => {
    const [r, g, b, a] = scale(magnitude)
    return `rgba(${r}, ${g}, ${b}, ${+((a ?? 255) / 255).toFixed(3)})`
  }
}
