// The breakpoints, for JavaScript (useMediaQuery, matchMedia). The same names and widths as `screens` in tailwind.config.js,
// which the classes use (max-nav:, band:, ...); tests/unit/designTokens.test.ts keeps the two equal. A media query cannot
// read a CSS custom property, so these are plain numbers.
export const BREAKPOINTS = {
  phone: 640,
  md: 768,
  compact: 820,
  nav: 900,
  band: 1100,
  wide: 1240,
  wider: 1380,
  widest: 1480,
} as const

export type Breakpoint = keyof typeof BREAKPOINTS

/** A media query for "narrower than the breakpoint" (Tailwind's `max-<name>:`). */
export const below = (b: Breakpoint): string => `(max-width: ${BREAKPOINTS[b] - 1}px)`

/** A media query for "at least the breakpoint" (Tailwind's `<name>:`). */
export const atLeast = (b: Breakpoint): string => `(min-width: ${BREAKPOINTS[b]}px)`
