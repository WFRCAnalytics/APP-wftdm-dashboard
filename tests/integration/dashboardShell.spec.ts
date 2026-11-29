import { test, expect } from './_testTab'
import { routeDemoConfig } from './_siteConfig'
import type { WftdmDebugHook } from '../../src/main.tsx'

declare global {
  interface Window {
    __wftdm?: WftdmDebugHook
  }
}

// Real-browser dashboard shell/navigation/panel tests — real DuckDB-WASM,
// real Parquet, real public/demo-dashboard-config/ content (7 real
// calibration tabs + the permanent 8th "Test" tab). 040-test-suite-
// migration (T014): migrated off the retired synthetic
// tests/fixtures/dashboard-config/ 3-tab set ("Summary"/"Detail"/
// "Basemaps") — no _sharedFixtureLock usage, no per-test site-config
// rewrite; this file reads the SAME public/demo-dashboard-config/ every
// other already-migrated spec reads.

test.describe('User Story 1 - An analyst navigates a real, professionally-styled dashboard shell', () => {
  test('the visible tab set matches discovered config, and switching tabs changes content with no reload', async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    // SC-001: the real 7 calibration tabs, in public/demo-dashboard-config/
    // dashboard-config.yaml's own listed order, plus the permanent 8th "Test" tab
    // (its accessible NAME is "Test", via header.aria_label — but its raw
    // TEXT CONTENT is a single space, per header.tab, so allTextContents()
    // sees " " here, not "Test"; sidebarNav.spec.ts/testTabInvisibility.spec.ts
    // already cover the accessible-name assertion directly).
    //
    // Scoped to the real role="tablist" region — a real, confirmed
    // regression found during 014-graphic-walker-panel's own
    // implementation: an unscoped page.getByRole('tab') query also picks
    // up @kanaries/graphic-walker's own internal chart-navigation UI
    // (which also uses role="tab"), once a graphic-walker panel exists on
    // the active tab.
    const navTabs = page.getByRole('tablist').first()
    const tabs = await navTabs.getByRole('tab').allTextContents()
    expect(tabs).toEqual([
      'Summary',
      'Person & Households',
      'Tour',
      'Mode Choice',
      'Trip',
      'Network',
      'Explore',
      ' ',
    ])

    // FR-002: switching tabs changes content, no full page reload.
    let navigated = false
    // 'load' fires on a real reload only; framenavigated also fires for the page-address (#/slug) update
    page.on('load', () => {
      navigated = true
    })
    await page.getByRole('tab', { name: 'Person & Households' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Person & Households' })).toBeVisible()
    expect(navigated).toBe(false)

    // SC-004 (checkable properties): panel cards use border/shadow tokens,
    // not unstyled default HTML. Real demo panel: "Auto Ownership by
    // Household Segment" (dashboard-2-person-household.yaml). Known DOM
    // depth: CardTitle text -> CardHeader -> Card (panelCard.tsx), so two
    // parent hops from the title text lands on the actual Card element —
    // same depth the retired fixture test already relied on.
    const cardEl = page.getByText('Auto Ownership by Household Segment', { exact: true }).locator('..').locator('..')
    await expect(cardEl).toHaveClass(/border/)
    const borderStyle = await cardEl.evaluate((el) => getComputedStyle(el).borderStyle)
    expect(borderStyle).toBe('solid')
  })
})

test.describe('User Story 2 - An analyst sees a real number, computed from real data', () => {
  test('a value-box panel displays a number matching its underlying real data', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    // SC-002: real Summary-tab KPIs (dashboard-1-summary.yaml, pinned to
    // activitysim-baseline, summary_kpis metric) — 5,000 households /
    // 15,212 total VMT.
    //
    // Previously asserted the unformatted "5000" here, not "5,000" — a
    // real, confirmed, then-out-of-scope bug (COUNT(*)-derived integer
    // columns arriving as JS `bigint`, silently skipping formatValue.ts's
    // comma-grouped format string) documented at length in this test's own
    // prior comment. Fixed at its root: `services/duckdb.ts#initDuckDB()`
    // now sets `query: { castBigIntToDouble: true }`, so total_households
    // (and every other COUNT(*)-derived column) arrives as a real `number`
    // — formatValue.ts's existing `{:,.0f}` handling now applies
    // correctly, with zero change to formatValue.ts itself. See
    // PIPELINE.md's own recorded finding for the full account (this was
    // one of three independent panel types found hitting the same root
    // cause). total_vmt (a SUM()-derived DOUBLE, never bigint) was already
    // unaffected either way and stays "15,212".
    await expect(page.getByText('Households', { exact: true })).toBeVisible()
    await expect(page.getByText('5,000', { exact: true })).toBeVisible()
    await expect(page.getByText('Total VMT', { exact: true })).toBeVisible()
    // Now rendered with a trailing unit ("15,212 mi") since a later
    // session gave this panel a `format: "{:,.0f} mi"` + `gauge:` config
    // (dashboard-1-summary.yaml) to demonstrate the radial-gauge valuebox
    // mode — the underlying number is unchanged.
    await expect(page.getByText('15,212 mi', { exact: true })).toBeVisible()
  })
})

test.describe('User Story 3 - An analyst sees a real, filter-reactive chart', () => {
  // 057-observable-plot-conversion: this panel was `type: the retired chart library` until
  // this feature converted it to `type: observable-plot` (contracts/
  // panel-conversions.md) — the query/data it renders is byte-for-byte
  // unchanged (FR-005), only the rendering engine differs.
  test('an observable-plot panel renders real data from real ActivitySim scenarios', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })
    // Real Summary-tab observable-plot panel: "Average Trip Distance by
    // Purpose" (trip_distance_by_purpose, unpinned — a real multi-scenario
    // union per 038-all-loaded-scenarios, one fill category per active
    // scenario, per the panel's own `fill: scenario` config).
    const chartCard = page.getByText('Average Trip Distance by Purpose', { exact: true }).locator('..').locator('..')
    await expect(chartCard.locator('.observable-plot-chart svg[viewBox]')).toBeVisible({ timeout: 10_000 })

    // 3 real active demo scenarios (activitysim-baseline/-density-variant/
    // -transit-variant) — one legend swatch entry each, per the panel's
    // own `fill: scenario` config (observablePlotPanel.spec.ts's own
    // established "assert real category labels by name" convention,
    // preferred here over counting anonymous DOM nodes whose exact markup
    // isn't part of Plot's own public contract).
    const legend = chartCard.locator('.observable-plot-chart [class*="-swatches"]')
    await expect(legend).toBeVisible()
    await expect(legend).toContainText('activitysim-baseline')
    await expect(legend).toContainText('activitysim-density-variant')
    await expect(legend).toContainText('activitysim-transit-variant')

    // 040-test-suite-migration: the retired fixture test also exercised
    // `$filters.purpose` global-filter reactivity (a filter change
    // re-queries and redraws in place, same container, no reload).
    // Confirmed via a direct grep sweep, not assumed: NO real
    // public/demo-dashboard-config/*.yaml panel declares a top-level
    // `filters:` block or references `$filters.` anywhere — this real
    // grammar mechanism (state/filterState.ts, hooks/useFilterState.ts,
    // sqlExpander.ts's own $filters. expansion) currently has ZERO real
    // demo-content integration coverage, the same class of gap
    // 038-all-loaded-scenarios' own audit already found and documented
    // for $baseline (see the describe block removed below). Its SQL-
    // expansion correctness stays covered at the unit level
    // (tests/unit/sqlExpander.test.ts's own $filters.* cases) — flagged
    // here, not silently dropped, as a real gap worth its own follow-up
    // (either adding a real filter_ids panel to the demo content, or a
    // dedicated dashboard-8-test.yaml row) rather than fabricated here.
  })

  // 057-observable-plot-conversion: rewritten for the same panel's new
  // engine. The bug this test originally guarded (the retired chart panel's own
  // 015-theme-toggle fix) doesn't apply to Observable Plot's own,
  // separately-proven dark-mode fix — @observablehq/plot's generated SVG
  // hardcodes `--plot-background: white` (confirmed directly against the
  // installed package's source, research.md §8), which ObservablePlotPanel.tsx
  // already overrides with the real, current `--card` token via
  // getComputedStyle(), applied directly to the chart <svg> as an inline
  // style (src/panels/ObservablePlotPanel.tsx). This test proves that
  // fix live rather than merely trusting the source comment.
  test('an observable-plot panel matches the app theme in dark mode — real --card token, no re-query', async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })
    const chartCard = page.getByText('Average Trip Distance by Purpose', { exact: true }).locator('..').locator('..')
    const svg = chartCard.locator('.observable-plot-chart svg[viewBox]')
    await expect(svg).toBeVisible({ timeout: 10_000 })

    const queryCountBefore = await page.evaluate(() => window.__wftdm!.__debugQueryLog().length)

    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await page.waitForTimeout(300)

    // 033-shadcn-default-theme: --card dark is #171717 (tokens.css).
    const plotBackground = await svg.evaluate((el) => getComputedStyle(el).getPropertyValue('--plot-background').trim())
    expect(plotBackground).toBe('#252421') // the Paper dark --card

    // Text (axis ticks, legend labels) inherits currentColor from the
    // app's own text-foreground class — no separate fix needed for it,
    // confirmed by ObservablePlotPanel.tsx's own header comment; not
    // re-asserted here since it was never the bug this file's own prior
    // the retired chart library-specific version guarded.

    // A theme flip must not re-query DuckDB-WASM — only colors change.
    await page.waitForTimeout(300)
    const queryCountAfter = await page.evaluate(() => window.__wftdm!.__debugQueryLog().length)
    expect(queryCountAfter).toBe(queryCountBefore)
  })
})

test.describe('Panel error isolation (SC-006, FR-010)', () => {
  test("a broken panel's failure does not prevent sibling panels from rendering", async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })
    await page.getByRole('tab', { name: 'Test' }).click()

    // dashboard-8-test.yaml's own real broken-panel content
    // (row_missing_metric: metric: __nonexistent_metric__) shows a
    // scoped error — real rendered text confirmed directly (not assumed
    // from src/panels/TablePanel.tsx's own PanelErrorState message alone).
    // A default 5s timeout is no longer reliable here — the Test tab has
    // grown substantially crowded across several later features (each
    // adding its own real broken/edge-case fixture rows), so this panel's
    // own error can take longer than 5s to resolve under real DuckDB-WASM
    // contention from every sibling panel's own concurrent query. Same
    // class of fix sankeyPanel.spec.ts's own Test-tab assertions already
    // use.
    const brokenCard = page.getByText('Broken Table Panel (missing metric)', { exact: true }).locator('..').locator('..')
    await expect(brokenCard.getByText("Couldn't load this table")).toBeVisible({ timeout: 20_000 })

    // ...while a real, WORKING sibling elsewhere on the same "Test" tab
    // (row_gw_expandable's "Free-form Visual Analytics (expandable)" — a
    // real graphic-walker panel bound to trip_mode_share/
    // activitysim-baseline, valid config, no error) still renders. This
    // is the same-tab isolation proof the retired fixture test's own
    // "Detail" tab pairing made — dashboard-8-test.yaml has no row that
    // pairs one broken + one working panel directly, so this uses two
    // real rows on the SAME rendered tab instead (full_page: true +
    // multiple panels ⇒ ordinary card-grid rendering, per this tab's own
    // documented misconfiguration behavior — every row renders together,
    // not just one).
    const workingCard = page.getByText('Free-form Visual Analytics (expandable)', { exact: true }).locator('..').locator('..')
    await expect(workingCard.getByText("Couldn't load", { exact: false })).toHaveCount(0)
  })
})

// 019-baseline-diff-consumption's own $baseline/comparison: diff describe
// block is DELIBERATELY REMOVED, not migrated — a real, confirmed gap
// found while researching what to migrate it to, not silently worked
// around: 038-all-loaded-scenarios' own real audit (CLAUDE.md's own
// Implementation-order item 25) already established that ZERO panels in
// public/demo-dashboard-config/ use `comparison: diff` or `$baseline`
// anywhere, and dashboard-8-test.yaml's own real scope (per its header
// comment) is broken/edge-case panel coverage, not a home for a genuinely
// WORKING feature-correctness assertion. $baseline's own SQL-expansion
// correctness stays covered at the unit level
// (tests/unit/sqlExpander.test.ts). Flagged as a real, separate gap for
// its own follow-up (either a real demo panel or a dedicated
// dashboard-8-test.yaml addition), matching the $filters. gap noted above
// — not fabricated fixture-only content this whole migration exists to
// retire.

// 028-dashboard-branding: deployer-configurable header title/logo. The
// retired fixture's own dashboard-config carried a synthetic
// title + data-URI logo pair specifically to avoid a network dependency;
// the real public/demo-dashboard-config/dashboard-config.yaml carries WFRC's own
// real branding (a real https:// logo URL, light + dark variants) — see
// that file's own content. Confirmed via CLAUDE.md's own 028/036 history
// that loadDashboardBranding()'s real/demo-root precedence and the
// logoUrl/logoUrlDark/title fields are unchanged by this migration.
test.describe('028-dashboard-branding', () => {
  test('the real WFRC logo renders in the header, using the light-mode variant by default, and sets the tab title', async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    const logo = page.locator('.dashboard-brand-logo')
    await expect(logo).toBeVisible()
    // The real demo branding's light-mode logo URL (public/
    // demo-dashboard-config/dashboard-config.yaml) — asserting the real, current
    // WFRC brand asset path, not a placeholder fixture data URI.
    expect(await logo.getAttribute('src')).toContain('WFRC_logo_horizontal_color_transparent.png')
    await expect(page.locator('.dashboard-brand-title')).toHaveCount(0) // logo present -> no redundant text

    expect(await page.title()).toBe('WFRC TDM Calibration Dashboard')
  })

  test('switching to dark mode swaps in the logoUrlDark variant', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    await page.evaluate(() => document.documentElement.classList.add('dark'))
    const logo = page.locator('.dashboard-brand-logo')
    await expect(async () => {
      expect(await logo.getAttribute('src')).toContain('WFRC_logo_horizontal_white_transparent.png')
    }).toPass({ timeout: 5_000 })
  })

  test('a logo that fails to load falls back to the configured title text, never a broken image', async ({
    page,
  }) => {
    // Overrides just this one request's response with a fully synthetic
    // body (mirroring the real demo branding's own title, only logoUrl
    // swapped) rather than route.fetch()-based re-routing of the real
    // response.
    const realBranding = {
      pages: [
        'dashboard-1-summary.yaml',
        'dashboard-2-person-household.yaml',
        'dashboard-3-tour-models.yaml',
        'dashboard-4-mode-choice.yaml',
        'dashboard-5-trip-models.yaml',
        'dashboard-6-network.yaml',
        'dashboard-7-explore.yaml',
        'dashboard-8-test.yaml',
      ],
      title: 'WFRC TDM Calibration Dashboard',
      logo: { light: '/definitely-does-not-exist-logo.png' },
    }
    await routeDemoConfig(page, realBranding)

    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    // FR-004: once the <img>'s own error event fires, the component falls
    // back to plain title text — never leaves a broken-image icon showing.
    await expect(page.locator('.dashboard-brand-title')).toBeVisible({ timeout: 10_000 })
    await expect(page.locator('.dashboard-brand-logo')).toHaveCount(0)
  })
})

// Phase 2 of the app-wide UI/UX redesign (wftdm-design-system skill) —
// shell/nav. Verified in BOTH themes via real getComputedStyle() reads,
// per the skill's own non-negotiable dual-theme requirement.
test.describe('Phase 2 — shell/nav redesign (wftdm-design-system)', () => {
  test("the active tab's real header.title renders as a page-level heading; header.description renders only when present", async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    // Summary (landing tab): real header.title, no header.description —
    // confirmed via a direct grep sweep that NO real
    // public/demo-dashboard-config/*.yaml tab sets header.description
    // (every `description:` hit in that tree is a PANEL-level field, a
    // different, pre-existing grammar key — not this one). The optional
    // paragraph must not render as an empty node or literal "undefined".
    await expect(page.getByRole('heading', { level: 1, name: 'Summary' })).toBeVisible()
    await expect(page.getByText('undefined', { exact: true })).toHaveCount(0)

    // The "Test" tab's own real header.title IS multi-word and distinct —
    // confirms the heading tracks the real active tab, not a stale value.
    await page.getByRole('tab', { name: 'Test' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Test / Broken Panels' })).toBeVisible()
  })

  test('the page title uses the Page Title role\'s real computed size/weight in both light and dark', async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    const heading = page.getByRole('heading', { level: 1, name: 'Summary' })
    const readStyle = () =>
      heading.evaluate((el) => {
        const cs = getComputedStyle(el)
        return { fontSize: cs.fontSize, fontWeight: cs.fontWeight }
      })

    // Corridor Pro page title: 28px/600 at the top of the page (it turns compact, 21px, after 70px of scroll) — real
    // computed values, not a class-name-string assertion.
    let style = await readStyle()
    expect(parseFloat(style.fontSize)).toBeCloseTo(Math.min(34, Math.max(26, 0.026 * page.viewportSize()!.width)), 1) // --text-page: clamp(26px, 2.6vw, 34px)
    expect(style.fontWeight).toBe('650') // --heading-weight (Mona Sans expanded)

    await page.evaluate(() => document.documentElement.classList.add('dark'))
    style = await readStyle()
    expect(parseFloat(style.fontSize)).toBeCloseTo(Math.min(34, Math.max(26, 0.026 * page.viewportSize()!.width)), 1) // --text-page: clamp(26px, 2.6vw, 34px)
    expect(style.fontWeight).toBe('650') // --heading-weight (Mona Sans expanded)
  })

  test('panel titles render smaller than the page title in both themes — the correct hierarchy, not inverted', async ({
    page,
  }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    const pageTitle = page.getByRole('heading', { level: 1, name: 'Summary' })
    const panelTitle = page.getByRole('heading', { level: 3, name: 'Total Trips by Mode' })
    const readPx = (locator: typeof pageTitle) =>
      locator.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))

    for (const dark of [false, true]) {
      if (dark) await page.evaluate(() => document.documentElement.classList.add('dark'))
      const [pageSize, panelSize] = await Promise.all([readPx(pageTitle), readPx(panelTitle)])
      expect(pageSize).toBeGreaterThan(panelSize)
      expect(panelSize).toBe(15) // --text-title: tile title (project-docs/redesign/02-layout-and-components.md section 2)
    }
  })

  test('the sidebar carries a real, non-empty box-shadow in both light and dark', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    const header = page.locator('[data-sidebar="sidebar"]')
    const readShadow = () => header.evaluate((el) => getComputedStyle(el).boxShadow)

    // The redesign's tier-1 elevation (--sh1): an inset highlight plus two drop layers, so a real computed
    // box-shadow lists at least three layers (the exact rgba values differ per theme, so only the shape is asserted).
    const layers = (s: string) => s.split(/,(?![^(]*\))/).length
    let shadow = await readShadow()
    expect(shadow).not.toBe('none')
    expect(layers(shadow)).toBeGreaterThanOrEqual(3)

    await page.evaluate(() => document.documentElement.classList.add('dark'))
    shadow = await readShadow()
    expect(shadow).not.toBe('none')
    expect(layers(shadow)).toBeGreaterThanOrEqual(3)
  })

  test("DashboardBrand's text-only fallback uses the Page Title role's real computed size in both themes", async ({
    page,
  }) => {
    // Same broken-logo route-mock technique as the 028-dashboard-branding
    // suite above.
    const realBranding = {
      pages: [
        'dashboard-1-summary.yaml',
        'dashboard-2-person-household.yaml',
        'dashboard-3-tour-models.yaml',
        'dashboard-4-mode-choice.yaml',
        'dashboard-5-trip-models.yaml',
        'dashboard-6-network.yaml',
        'dashboard-7-explore.yaml',
        'dashboard-8-test.yaml',
      ],
      title: 'WFRC TDM Calibration Dashboard',
      logo: { light: '/definitely-does-not-exist-logo.png' },
    }
    await routeDemoConfig(page, realBranding)

    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })

    const brandTitle = page.locator('.dashboard-brand-title')
    await expect(brandTitle).toBeVisible({ timeout: 10_000 })
    const readSize = () => brandTitle.evaluate((el) => getComputedStyle(el).fontSize)

    let size = await readSize()
    expect(size).toBe('21px') // text-xl folds onto --text-page-compact

    await page.evaluate(() => document.documentElement.classList.add('dark'))
    size = await readSize()
    expect(size).toBe('21px') // text-xl folds onto --text-page-compact
  })
})

// Redesign P2: sticky page header and the small-screen navigation sheet.
test.describe('redesign P2 — page header and mobile navigation', () => {
  test('the sticky page header turns compact after 70px of scroll and the title shrinks', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })
    await page.getByRole('tab', { name: 'Mode Choice' }).click()
    const header = page.locator('header').first()
    await expect(header).toHaveAttribute('data-compact', 'false')

    await page.mouse.move(900, 400)
    await page.mouse.wheel(0, 600)
    await expect(header).toHaveAttribute('data-compact', 'true')
    await expect(header.getByRole('heading', { level: 1 })).toHaveCSS('font-size', '21px')
    // Still pinned to the top of the viewport.
    expect((await header.boundingBox())!.y).toBe(0)

    await page.mouse.wheel(0, -2000)
    await expect(header).toHaveAttribute('data-compact', 'false')
  })

  test('below 760px the nav is a sheet opened from the header menu button', async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 800 })
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })
    await expect(page.locator('[data-sidebar="sidebar"]')).toHaveCount(0)

    await page.getByRole('button', { name: 'Open navigation' }).click()
    const nav = page.locator('[data-sidebar="sidebar"]')
    await expect(nav).toBeVisible()
    await nav.getByRole('tab', { name: 'Mode Choice' }).click()
    // Choosing a tab closes the sheet and shows that tab.
    await expect(nav).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  })

  test('the nav bottom group holds Settings and a light/dark toggle that works with Settings closed', async ({ page }) => {
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 30_000 })
    const nav = page.locator('[data-sidebar="sidebar"]')
    await expect(nav.getByRole('button', { name: 'Settings' })).toBeVisible()
    // 063 redesign (P10): Documentation moved into the Settings modal as its fourth tab.
    await expect(nav.getByRole('button', { name: 'Documentation' })).toHaveCount(0)

    const before = await page.evaluate(() => document.documentElement.classList.contains('dark'))
    // the theme button cycles System, Light, Dark: within three presses the resolved theme must have flipped
    let flipped = false
    for (let i = 0; i < 3 && !flipped; i++) {
      await nav.getByRole('button', { name: /^Theme:/ }).click()
      flipped = (await page.evaluate(() => document.documentElement.classList.contains('dark'))) !== before
    }
    expect(flipped).toBe(true)
  })
})
