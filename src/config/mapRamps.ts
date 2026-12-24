// The map colour ramps on offer: the ColorBrewer and matplotlib sets GIS tools ship, grouped as a picker lists them. Pure
// (schema.ts reads the ids); the colours come from d3-scale-chromatic in charts/lib/mapRamps.ts.
export const RAMP_GROUPS = [
  {
    label: 'Perceptually uniform',
    ramps: [['viridis', 'Viridis'], ['magma', 'Magma'], ['inferno', 'Inferno'], ['plasma', 'Plasma'], ['cividis', 'Cividis']],
  },
  {
    label: 'Multi-hue',
    ramps: [['ylgnbu', 'YlGnBu'], ['ylorrd', 'YlOrRd'], ['ylorbr', 'YlOrBr'], ['ylgn', 'YlGn'], ['gnbu', 'GnBu'], ['bupu', 'BuPu'], ['pubugn', 'PuBuGn']],
  },
  {
    label: 'Single hue',
    ramps: [['blues', 'Blues'], ['greens', 'Greens'], ['oranges', 'Oranges'], ['reds', 'Reds'], ['purples', 'Purples'], ['greys', 'Greys']],
  },
] as const

export type MapRampId = (typeof RAMP_GROUPS)[number]['ramps'][number][0]

export const MAP_RAMP_IDS: MapRampId[] = RAMP_GROUPS.flatMap((g) => g.ramps.map((r) => r[0]))
export const DEFAULT_MAP_RAMP: MapRampId = 'magma'
