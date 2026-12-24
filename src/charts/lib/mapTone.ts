// Which way a map's colour ramps have to run. A ramp starts at the colour of the map under it, so it follows the BASEMAP's
// lightness, not the app theme: a dark theme over the default light basemap otherwise paints every low value near-black.
import type { BasemapSelection } from '@/panels/basemap/types'

const DARK_NAME = /dark|black|fiord|imagery|satellite/i
const NO_BASEMAP = /^(blank|none)$/i

/** True when the basemap is dark. With no basemap drawn, the map's background is the app's own, so the theme decides. */
export function darkBasemap(selection: BasemapSelection | undefined, themeDark: boolean): boolean {
  if (selection === undefined || (typeof selection === 'string' && NO_BASEMAP.test(selection))) return themeDark
  return DARK_NAME.test(typeof selection === 'string' ? selection : JSON.stringify(selection))
}
