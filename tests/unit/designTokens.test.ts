import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

// @ts-expect-error the Tailwind config is plain JavaScript with no type declarations
import tailwindConfig from '../../tailwind.config.js'

// Every design value (text size, spacing, radius, letter spacing, line height, shadow, blur, breakpoint, colour) is a token
// named once in src/styles/tokens.css (and exposed through tailwind.config.js). This test fails on a hand-set value anywhere
// else, so ad hoc sizes cannot creep back. A genuine exception goes in ALLOW below with the reason.

const ROOT = join(__dirname, '../..')
const SRC = join(ROOT, 'src')

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

const files = walk(SRC)
  .map((p) => relative(ROOT, p).replace(/\\/g, '/'))
  .filter((p) => /\.(tsx?|css)$/.test(p))
  .filter((p) => p !== 'src/styles/tokens.css' && !p.startsWith('src/demo/'))

const read = (p: string): string =>
  readFileSync(join(ROOT, p), 'utf-8')
    // comments may quote old values
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

/** A stylesheet without its @media / @container preludes (their widths are checked against the breakpoints instead). */
const withoutQueries = (text: string): string => text.replace(/@(media|container)[^{]*/g, '@query')

/** file -> substrings that are allowed in it, each with its reason */
const ALLOW: Record<string, string[]> = {
  // MapLibre's own controls are a fixed 29px button system; the sizes match its stylesheet
  'src/panels/mapControls.css': ['width: 29px', 'height: 29px', 'width: 30px', 'height: 30px'],
  // a glyph, not text: the sort arrow drawn beside a pivot header
  'src/charts/builder/pivotTable.css': ['font-size:8px'],
}

function violations(re: RegExp, filter?: (file: string, match: string) => boolean, strip = false): string[] {
  const out: string[] = []
  for (const f of files) {
    const text = strip ? withoutQueries(read(f)) : read(f)
    for (const m of text.matchAll(re)) {
      const hit = m[0]
      if ((ALLOW[f] ?? []).some((a) => hit.includes(a) || a.includes(hit))) continue
      if (filter && !filter(f, hit)) continue
      out.push(`${f}: ${hit}`)
    }
  }
  return out
}

describe('design values come from tokens (src/styles/tokens.css)', () => {
  it('no Tailwind class carries a hand-set length (text-[13px], p-[7px], rounded-[15px], tracking-[0.06em] ...)', () => {
    // a container query (@max-[212px]) is a layout threshold of its own and is allowed
    // inside a compound value (grid-cols-[...], w-[min(...)]) lengths are --spacing(n) too; a 1-2px nudge is allowed
    expect(violations(/(?<![@\w-])[a-z][a-z-]*-\[[^\]]*(?<![0-9a-zA-Z.])([3-9]|[1-9][0-9]+)(\.[0-9]+)?px[^\]]*\]/g)).toEqual([])
    expect(violations(/(?<![@\w-])[a-z][a-z-]*-\[-?[0-9]*\.?[0-9]+(px|rem|em)\]/g)).toEqual([])
  })

  it('no Tailwind class carries a hand-set shadow or colour', () => {
    expect(violations(/(?<![\w-])(shadow|bg|text|border|fill|stroke|ring|outline|from|to|via)-\[(#|rgba?\(|hsla?\()[^\]]*\]/g)).toEqual([])
    expect(violations(/(?<![\w-])shadow-\[(?!var\()[^\]]+\]/g)).toEqual([])
  })

  it('no stylesheet, inline style or cssText sets a size, spacing, radius, type or blur value in px outside the token scale', () => {
    const props =
      /(?<![\w-])(font-size|line-height|letter-spacing|border-radius|padding[a-z-]*|margin[a-z-]*|gap|row-gap|column-gap|top|left|right|bottom|inset|width|height|min-width|min-height|max-width|max-height|flex-basis|grid-template-columns|fontSize|lineHeight|borderRadius|padding[A-Za-z]*|margin[A-Za-z]*|minWidth|maxWidth|minHeight|maxHeight)\s*:\s*[^;{}\n]*?(?<![\w.(-])([2-9]|[1-9][0-9]+)(\.[0-9]+)?px/g
    expect(violations(props, undefined, true)).toEqual([])
    expect(violations(/blur\(\s*[0-9]+px\s*\)/g)).toEqual([])
  })

  it('every media query width is a named breakpoint (tailwind.config.js screens)', () => {
    const screens = Object.values((tailwindConfig as { theme: { screens: Record<string, string> } }).theme.screens).map((v) => parseInt(v, 10))
    const bad: string[] = []
    for (const f of files.filter((p) => p.endsWith('.css'))) {
      for (const m of read(f).matchAll(/@media[^{]*?\((?:max|min)-width:\s*([0-9]+)px\)/g)) {
        const w = Number(m[1])
        // `max-width: 899px` is the CSS spelling of "below the 900px breakpoint"
        if (!screens.includes(w) && !screens.includes(w + 1)) bad.push(`${f}: ${m[0]}`)
      }
    }
    expect(bad).toEqual([])
  })

  it('no stylesheet writes a literal colour (hex or rgb) outside tokens.css', () => {
    const css = violations(/#[0-9a-fA-F]{3,8}\b|rgba?\([0-9][^)]*\)/g, (f, hit) => f.endsWith('.css') && !hit.startsWith('#%'))
    // data: URIs carry their own escaped colours (%23...), which the pattern above does not match
    expect(css).toEqual([])
  })

  it('global stacking layers are named (z-raised ... z-tooltip); only local order 1-9 is a bare number', () => {
    expect(violations(/(?<![\w-])z-(\[[0-9]{2,}\]|[1-9][0-9]+)(?![\w-])/g)).toEqual([])
    expect(violations(/z-index\s*:\s*[1-9][0-9]+/g)).toEqual([])
  })

  it('the JavaScript breakpoints (lib/breakpoints.ts) are the same as the Tailwind screens', async () => {
    const { BREAKPOINTS } = await import('../../src/lib/breakpoints')
    const screens = (tailwindConfig as { theme: { screens: Record<string, string> } }).theme.screens
    expect(Object.fromEntries(Object.entries(screens).map(([k, v]) => [k, parseInt(v, 10)]))).toEqual(BREAKPOINTS)
  })

  it('a media query written in code uses lib/breakpoints.ts, never a hand-set or var() width', () => {
    expect(violations(/(useMediaQuery|matchMedia)\(\s*['"`][^'"`]*[0-9]+px/g)).toEqual([])
    expect(violations(/\((min|max)-(width|height):\s*calc\(var/g)).toEqual([])
  })

  it('custom properties are never used inside a media or container query (they do not resolve there)', () => {
    expect(violations(/@(media|container)[^{]*var\(/g, (f) => f.endsWith('.css'))).toEqual([])
  })
})

describe('values the accent engine copies from tokens stay equal to them', () => {
  it('services/theme.ts tunes the chart colours against the real --tile of each theme', async () => {
    const { LIGHT_TILE, DARK_TILE } = await import('../../src/services/theme')
    const css = readFileSync(join(SRC, 'styles/tokens.css'), 'utf-8')
    const light = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')))
    const dark = css.slice(css.indexOf('.dark {'), css.indexOf('\n}', css.indexOf('.dark {')))
    expect(light).toContain(`--tile: ${LIGHT_TILE};`)
    expect(dark).toContain(`--tile: ${DARK_TILE};`)
  })
})

describe('the categorical fallback palette is the light chart tokens', () => {
  it('panels/chartColor.ts CATEGORY_FALLBACK_HEX equals --chart-1..8 in :root', async () => {
    const { CATEGORY_FALLBACK_HEX, CATEGORY_TOKEN_VARS } = await import('../../src/panels/chartColor')
    const css = readFileSync(join(SRC, 'styles/tokens.css'), 'utf-8')
    const root = css.slice(css.indexOf(':root {'), css.indexOf('\n}', css.indexOf(':root {')))
    CATEGORY_TOKEN_VARS.forEach((name, i) => expect(root).toContain(`${name}: ${CATEGORY_FALLBACK_HEX[i]};`))
  })
})
