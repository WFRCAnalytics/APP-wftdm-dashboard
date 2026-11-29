---
name: wftdm-design-system
description: This dashboard's own design system — the token scales every visual value comes from (type, spacing, radius, concentric nesting, letter spacing, line height, shadow, blur, focus, breakpoints, colour), the fonts (Hanken Grotesk, Mona Sans expanded headings, Red Hat Mono), the Paper surface palette, KPI icons, and the guard test that rejects hand-set values. Consult it BEFORE writing or reviewing ANY Tailwind class, inline style, cssText string or stylesheet rule that sets a size, spacing, radius, shadow, colour or breakpoint anywhere in src/ (nav, shell, Settings, tiles, charts, maps, Explore), and whenever the user asks to restyle, polish, redesign or make something consistent, or asks about dark mode. Also use it when adding a new visual value: the answer is a token, never a one-off.
---

# WFTDM Dashboard Design System

**The rule: every design value is a token named once and referenced everywhere else.** Font sizes, colours, spacing,
padding, gaps, offsets, radii, letter spacing, line heights, shadows, blurs, focus outlines and breakpoints live in
`src/styles/tokens.css` (custom properties) and are exposed as Tailwind utilities by `tailwind.config.js`. Components, chart
kinds, map code, inline styles, `cssText` strings and stylesheets use only the names. No `text-[13px]`, `p-[7px]`,
`rounded-[15px]`, `shadow-[0_1px…]`, `bg-[#…]`, `padding: 7px` or `font-size: 13px` anywhere outside `tokens.css`.

`tests/unit/designTokens.test.ts` enforces this: it fails on a hand-set length in a class, a hand-set shadow or colour in a
class, a px size/spacing/radius/type/blur value in a stylesheet, inline style or cssText, a media query whose width is not a
named breakpoint, a literal colour in a stylesheet, and a `var()` inside a media or container query. A genuine exception
goes in its `ALLOW` table with the reason (today: MapLibre's fixed 29px controls, an 8px sort-arrow glyph).

**When no step fits, add a token** (one row in `tokens.css`, one key in `tailwind.config.js` if a class needs it, a comment
saying what it is for) rather than writing a value inline. Then use it everywhere the same role appears.

## Fonts

| Role | Token | Face |
|---|---|---|
| Body, labels, every number (KPI values, tables, tooltips, deltas, counts) | `--font-body`, `font-body` | Hanken Grotesk Variable, with `tabular-nums` where digits line up |
| Headings (page, tile, dialog, section titles, brand) | `--font-heading`, `font-heading` | Mona Sans Variable. Real headings (`h1`–`h6.font-heading`, `.dashboard-brand-title`) are drawn expanded: `--heading-stretch` 112%, `--heading-weight` 650. Buttons, tabs and nav items also use `font-heading` but stay normal width. |
| Code only (SQL, file paths, keys, hex codes) | `--font-mono`, `font-mono` | Red Hat Mono Variable. Never for numbers: the user rejected mono figures. |

All three are bundled from `@fontsource-variable/*` and imported in `src/main.tsx` (Mona Sans via `standard.css`, which
carries the width axis). The Appearance picker's default is `DEFAULT_FONT = 'Hanken Grotesk'`.

## Type scale (`text-*`)

| Class | Token | Size | Use |
|---|---|---|---|
| `text-caption` | `--text-caption` | 11.5px | uppercase labels (KPI headings), chips, counts, axis ticks |
| `text-meta` | `--text-meta` | 12.5px | secondary lines, legends, notes, table and menu detail |
| `text-body` | `--text-body` | 14px | running text, controls, navigation |
| `text-title` | `--text-title` | 15px | tile and panel titles |
| `text-section` | `--text-section` | 18px | dialog and Settings section titles |
| `text-page-compact` | `--text-page-compact` | 21px | page title once the header turns compact |
| `text-page` | `--text-page` | clamp(26–34px) | page titles |
| `text-kpi` | `--text-kpi` | clamp(30–42px) | KPI values |

Tailwind's own names are folded onto these steps (`xs` = meta, `sm` = body, `base` = title, `lg` = section, `xl` =
page-compact, `2xl`/`3xl` = page). Plain CSS writes `font-size: var(--text-meta)`. `--chart-fs` (11.5, unitless for
JavaScript) equals the caption step.

Uppercase label: `text-caption font-semibold uppercase tracking-wider text-[var(--mute)]`.
Weights: 400, 500, 600, and 650 for expanded headings.

## Spacing and sizing

One unit: Tailwind's `--spacing` (0.25rem = 4px). Classes use its steps (`p-3`, `gap-1.5`, `w-58`, `-mt-0.5`); plain CSS,
inline styles and cssText write `calc(var(--spacing) * N)`. Steps are whole or half units (2px resolution). `1px` is a
hairline and is written as `px` / `1px`. Relative sizes (`%`, `vw`, `ch`, `min(...)`) are fine.

## Radius and concentric corners

| Class | Token | Value | Use |
|---|---|---|---|
| `rounded-xs` | `--radius-xs` | 2px | swatches, bar ends |
| `rounded` | `--radius-base` | 4px | small chips, inline code |
| `rounded-sm` | `--radius-sm` | 6px | inputs inside a control |
| `rounded-md` | `--radius-md` | 8px | buttons, menu items, popovers |
| `rounded-lg` | `--radius-lg` (= `--radius`) | 10px | cards and tiles |
| `rounded-xl` | `--radius-xl` | 12px | floating panels |
| `rounded-2xl` | `--radius-2xl` | 16px | navigation buttons, large glass controls |
| `rounded-3xl` | `--radius-3xl` | 24px | the floating control bar and similar |
| `rounded-full` | `--radius-full` | 9999px | pills, dots |

**Nested corners are concentric: outer radius = inner radius + the inset between them.** A container that holds rounded
items takes a `nest-*` utility (defined in `tokens.css`), which names the items' radius and its inset once and derives its
own corner. Inside it, items take `rounded-nested` and the padding that makes the inset takes `p-nest` / `px-nest` / `py-nest`.

| Container | Items | Inset | Container corner | Used by |
|---|---|---|---|---|
| `nest-menu` | `--radius-md` 8px | 6px | 14px | Select, DropdownMenu, combobox, tile and page export menus |
| `nest-panel` | `--radius-xl` 12px | 12px | 24px | Settings dialog (tab list) |
| `nest-rail` | `--radius-2xl` 16px | 10px | 26px | floating navigation rail and its buttons |
| `nest-track` / `nest-track-lg` | `--radius-xl` 12px | 2px / 4px | 14px / 16px | a Segmented control stacked one option per line |

A new menu-like or panel-like container reuses one of these; a genuinely new nesting adds one `nest-*` utility. Pills inside
pill tracks are `rounded-full` inside `rounded-full`, which is concentric only when the inset is the same on every side: a knob,
tag or dot at a pill's end sits as far from the end as from the top and bottom (border included). Pick the padding from the
heights: `(outer height - inner height) / 2 - border`. Switch thumbs (`switch.tsx`, the Compare toggle in `controlBar.tsx`)
are 2px from the track on every side in both states; scenario-list tags are `h-5` so the chip's end padding can match.

## Letter spacing and line height

`tracking-tighter` (-0.025em, page titles), `tracking-tight` (-0.015em, headings and KPI values), `tracking-normal`,
`tracking-wide` (0.02em, small column headers), `tracking-wider` (0.06em, uppercase labels).
`leading-none` (1), `leading-tight` (1.1, titles and KPI values), `leading-snug` (1.3), `leading-normal` (1.45, body),
`leading-relaxed` (1.6, prose). CSS writes `var(--tracking-*)` / `var(--leading-*)`.

## Elevation, blur, focus, strokes

- Shadows: `shadow-tile` (`--sh1`, tiles), `shadow-float` (`--sh2`, floating glass and dialogs), `shadow-pill` (selected
  pill), `shadow-sm` / `shadow` / `shadow-lg` (shadcn tiers), `shadow-hairline`, `shadow-inset-hi`, `shadow-inset-line`,
  `shadow-brand-mark`, and `--shadow-focus` for an input's focus halo in plain CSS. Never a literal box-shadow.
- Blur: `backdrop-blur-glass` (20px), `backdrop-blur-tip` (16px), `backdrop-blur-scrim` (6px); CSS `blur(var(--blur-*))`.
- Focus outlines: `--focus-width` and `--focus-offset` (2px) in CSS; `outline-2 outline-offset-2` in classes.
- Strokes: 1px hairlines; `border-strong` (`--stroke-strong`, 1.5px) for check boxes on swatches.
- `--scrim` is the backdrop behind modal dialogs and the mobile navigation.

## Stacking layers

Bottom to top: `z-raised` (10), `z-header` (30), `z-float` (40: rail, export menus, assistant button), `z-picker` (45),
`z-drawer` (50: side panels, plain dialogs), `z-modal` (60: Settings and its scrim), `z-menu` (70: menus, selects, popovers,
tooltips, above any dialog that opens them), `z-tooltip` (300: pointer-following chart tips), `--z-cover` (the export cover).
CSS writes `var(--z-*)`; something just above a layer is `calc(var(--z-menu) + 1)`. Bare numbers 1–9 are only local order
inside one component.

## Breakpoints

Named once in `tailwind.config.js` `screens`: `phone` 640, `md` 768, `compact` 820, `nav` 900, `band` 1100, `wide` 1240,
`wider` 1380, `widest` 1480. Classes use `max-nav:`, `band:` etc. A media query in plain CSS cannot read a custom property,
so it writes the same px value (`max-width: 899px` is the CSS spelling of "below `nav`"); the guard test checks every one.
Never put `var()` in a media or container query: it does not resolve there (this broke Explore's layout once).
Container queries (`@max-[212px]`) are a component's own threshold and are allowed.

## Colour

Surfaces and text are tokens with light values in `:root` and dark values in `.dark` (`--background`/`--bg`, `--card`/
`--tile`/`--surface`, `--muted`/`--tile-hi`, `--accent`, `--border`/`--line`, `--grid`, `--foreground`/`--ink`,
`--muted-foreground`/`--mute`, `--glass`, `--glass-line`). The current palette is **Paper**: light is a warm paper page
(`#f4f1ea`) with brighter sheet cards (`#fdfcf9`), warm rules and warm ink; dark is a dimmed warm charcoal (`#1c1b19`,
cards `#252421`), not near-black. The interface colour is `--brand` / `--brand-text` (navy), separate from the data colours
`--c-1..3` / `--chart-1..8`, which `services/theme.ts` derives from the user's three colours against `LIGHT_TILE` /
`DARK_TILE`; those two constants must equal `--tile` in each theme (the guard test checks).

- Never colour a difference green/red or use status colours (`--ok`, `--warn`, `--fail`) for series.
- Never use Tailwind's slash-opacity modifier on these hex tokens (`bg-muted/40` generates nothing); write
  `color-mix(in srgb, var(--token) X%, transparent)`.
- Literal colours are allowed only as data (palette presets, colour-picker swatches, basemap styles), as the raw default
  inputs of the accent engine, and as JavaScript fallbacks after `getComputedStyle` reads a token (map paint and canvas need
  real colour strings). A colour that styles the interface is a token.
- A new icon or check mark drawn on a coloured swatch uses `--on-swatch`.

## Icons

`lucide-react` only, resolved by name with `lib/iconComponentFor.ts`. Sizes come from the spacing steps: `size-3` (12px,
tight inline), `size-4` (16px, the default), `size-5` (20px, decorative), `size-7` (28px, empty/error states). KPI cells in the
hero band draw the valuebox `icon:` (a kebab-case lucide name) in a `size-7 rounded-md` square tinted `--tag-neutral-bg`
with `--brand-text` ink, beside the uppercase label; the demo summary page sets one per KPI (route, house, car, ruler,
users-round, car-front, bus-front, footprints).

## Dual theme (non-negotiable)

Every change is checked in light AND dark. `tests/unit/tokenContrast.test.ts` computes WCAG ratios for every text/surface
pair and every chart colour against the card in both themes (AA 4.5:1 for text, 3:1 for chart marks) and pins the palette's
hex values; update its pinned values only together with a deliberate palette change. Past bugs this class has caught:
chart backgrounds hard-coded white, dialog text inheriting browser black because Radix portals render outside the shell,
native form controls without `color-scheme`, SVG text with no `fill`, a check icon painted muted grey on the accent circle
(an item's icon rule overriding the indicator's colour).

Switching theme plays a wave: the new theme is revealed by a circle growing from where the viewer switched it
(`services/themeTransition.ts`, View Transitions API, called from `services/theme.ts#startThemeSync`; timing from
`--theme-wave-duration` / `--theme-wave-ease`). Under reduced motion it is a short cross-fade (`--theme-fade-duration`), nothing moving; without the API the switch is instant. Code that flips the
`dark` class itself for a moment (the export background swap) does not go through it and must not.

## Chart motion

Every SVG chart (dashboard chart kinds and Explore) moves through one engine, `src/charts/lib/motion.ts`; a chart kind never
animates its own entrance. A chart **enters** once, when it is first on screen: bars grow from their baseline (Plot charts from the
scale's zero, so negative and two-sided bars are right), lines and areas draw in along x, dots and cells pop in with a short sweep
(at most `--chart-motion-stagger`), radial charts (donut, sunburst, radar, chord) open from their centre, Sankey nodes appear then
flows draw in, labels fade in after the marks. Axes and gridlines never move (they are the landmarks). When the **data changes**
(scenario, year, Show, Group by, a sort, an Explore field), each mark moves from where it was to where it is (FLIP for rects, dots
and labels, path interpolation for lines, areas and arcs, a fill tween for colour); a mark with no partner fades in. A resize, a
theme switch or a hover never animates. Timing: `--chart-motion-duration` (600ms), `--chart-motion-ease` (entrance, ease-out),
`--chart-motion-update-ease` (moves, slow in and out), `--chart-fade-duration` (reduced motion: a fade, nothing moves).

A hand-drawn kind names its entrance with `data-enter` on its svg (`bars`, `bars-x`, `cells`, `radial` with `data-cx`/`data-cy`,
`flow`, `draw`, `pop`, `fade`); Plot charts need nothing. Mark keys: give a hand-drawn mark's group a `data-key` so an update pairs
it with the same datum. Animations use the Web Animations API with `fill: 'backwards'`: when one ends the element is exactly as
drawn, so cross-highlight's inline opacity, exports and measurements are untouched; exports call `settleMotion` first. Under
automated testing (`navigator.webdriver`) charts are still unless `<html data-chart-motion="on">` (see
`tests/integration/layoutChartMotion.spec.ts`).

## Skeletons

Every panel's loading placeholder is `panels/PanelSkeleton.tsx`, a silhouette chosen by `panels/skeleton.ts#skeletonShape`
(`KIND_SHAPE` per chart kind; a unit test fails when a new kind has none). Keep `animate-pulse` on it.

## History

`references/research.md` holds the original 2026-09 research (shadcn/ui, Vercel/Geist, Supabase, Grafana, Tremor). The
current fonts, palette and token system come from the 2026-11 type and colour study and token pass; the older Geist,
"never bold", 20px page title and WFRC-blue rules in that research no longer apply.
