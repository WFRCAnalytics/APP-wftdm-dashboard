/**
 * A CSS time (`700ms`, `.7s`, `0.7s`) in milliseconds; `fallback` when it is empty or not a time.
 *
 * Read a duration token through this, never with a bare parseFloat: the production build minifies `700ms` to `.7s`, and
 * parseFloat('.7s') is 0.7, which made the theme wave and the chart motion last under a millisecond on the deployed site.
 */
export function cssTime(value: string, fallback: number): number {
  const m = /^\s*(-?(?:\d+\.?\d*|\.\d+))(ms|s)\s*$/i.exec(value)
  if (!m) return fallback
  const n = Number(m[1])
  return m[2].toLowerCase() === 's' ? n * 1000 : n
}
