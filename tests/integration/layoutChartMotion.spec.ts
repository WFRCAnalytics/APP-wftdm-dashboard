import { test, expect, type Page } from '@playwright/test'

// Chart motion (src/charts/lib/motion.ts) on the real demo: a chart enters once (bars grow from their baseline), a change of data
// moves the marks to their new places, a resize does not animate, reduced motion only fades, and nothing is left behind when an
// animation ends. Under automated testing charts are still by default; these tests switch motion on with <html data-chart-motion="on">.

async function motionOn(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener('readystatechange', () => { document.documentElement.dataset.chartMotion = 'on' }, { once: true })
    // every animation started on a chart mark, with its first keyframe, so a test can read what was played after it ended
    const log: { tag: string; first: Record<string, unknown> }[] = []
    ;(window as unknown as { __motion: typeof log }).__motion = log
    const animate = Element.prototype.animate
    Element.prototype.animate = function (this: Element, keyframes, options) {
      const a = animate.call(this, keyframes, options)
      const svg = this.closest('svg')
      if (svg && this.tagName !== 'BUTTON') log.push({ tag: this.tagName, first: (Array.isArray(keyframes) ? keyframes[0] : {}) as Record<string, unknown> })
      return a
    }
  })
}

const played = (page: Page) => page.evaluate(() => (window as unknown as { __motion: { tag: string; first: Record<string, unknown> }[] }).__motion.slice())
const reset = (page: Page) => page.evaluate(() => { (window as unknown as { __motion: unknown[] }).__motion.length = 0 })
const chartAnimations = (page: Page) =>
  page.evaluate(() => document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && (a.effect as KeyframeEffect | null)?.target?.closest('svg')).length)

async function open(page: Page) {
  await page.setViewportSize({ width: 1400, height: 900 })
  await page.goto('/')
  await page.waitForFunction(() => document.querySelector('h1') && !document.body.innerText.includes('Connecting to DuckDB'), null, { timeout: 60_000 })
}

const RANKED = '[data-testid="tabbed-page"] svg g[aria-label="bar"] rect'

test('a chart enters once: bars grow from their baseline, and end exactly where the chart drew them', async ({ page }) => {
  await motionOn(page)
  await open(page)
  await expect(page.locator(RANKED).first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => (await played(page)).some((p) => p.tag === 'rect' && /^scale[XY]\(0\)/.test(String(p.first.transform))), { timeout: 10_000 }).toBe(true)
  // nothing is left behind: once it ends, a bar has no transform and sits at its drawn geometry
  await expect.poll(() => chartAnimations(page), { timeout: 10_000 }).toBe(0)
  const bar = page.locator(RANKED).first()
  const { attr, box } = await bar.evaluate((el: SVGRectElement) => ({ attr: Number(el.getAttribute('width')), box: el.getBoundingClientRect().width }))
  expect(Math.abs(attr - box)).toBeLessThan(1)
  expect(await bar.evaluate((el) => getComputedStyle(el).transform)).toBe('none')
})

test('a resize redraws without motion; a change of data moves the marks', async ({ page }) => {
  await motionOn(page)
  await open(page)
  await expect(page.locator(RANKED).first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => chartAnimations(page), { timeout: 10_000 }).toBe(0)
  await page.waitForTimeout(800)
  await reset(page)
  await page.setViewportSize({ width: 1400, height: 820 })
  await page.waitForTimeout(800)
  expect((await played(page)).length).toBe(0)
  // Show: % change re-reads every chart; the marks move (FLIP transforms) or fade in, they do not replay the entrance
  await page.getByRole('button', { name: '% change' }).first().click()
  await expect.poll(async () => (await played(page)).length, { timeout: 15_000 }).toBeGreaterThan(0)
  const moves = await played(page)
  expect(moves.some((p) => String(p.first.transform ?? '').startsWith('translate(') || p.first.opacity === 0)).toBe(true)
  expect(moves.some((p) => String(p.first.transform ?? '').startsWith('scaleY(0)'))).toBe(false)
  await expect.poll(() => chartAnimations(page), { timeout: 10_000 }).toBe(0)
})

test('reduced motion: a chart only fades in, nothing moves', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await motionOn(page)
  await open(page)
  await expect(page.locator(RANKED).first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(async () => (await played(page)).length, { timeout: 10_000 }).toBeGreaterThan(0)
  const all = await played(page)
  expect(all.every((p) => p.tag === 'svg' && p.first.opacity === 0 && p.first.transform === undefined)).toBe(true)
})

test('under automated testing charts are still unless a page asks for motion', async ({ page }) => {
  await page.addInitScript(() => {
    ;(window as unknown as { __n: number }).__n = 0
    const animate = Element.prototype.animate
    Element.prototype.animate = function (this: Element, k, o) {
      if (this.closest('svg')) (window as unknown as { __n: number }).__n++
      return animate.call(this, k, o)
    }
  })
  await open(page)
  await expect(page.locator(RANKED).first()).toBeVisible({ timeout: 60_000 })
  await page.waitForTimeout(800)
  expect(await page.evaluate(() => (window as unknown as { __n: number }).__n)).toBe(0)
})

test('an export taken while a chart is moving reads the finished chart', async ({ page }) => {
  await motionOn(page)
  await open(page)
  await expect(page.locator(RANKED).first()).toBeVisible({ timeout: 60_000 })
  await expect.poll(() => chartAnimations(page), { timeout: 10_000 }).toBe(0)
  await page.getByRole('button', { name: '% change' }).first().click()
  await expect.poll(() => chartAnimations(page), { timeout: 15_000 }).toBeGreaterThan(0)
  await page.getByRole('button', { name: 'Export Ranked by metric' }).click()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: /image \(SVG\)/ }).click()])
  expect(dl.suggestedFilename()).toMatch(/\.svg$/)
  // the export brought that chart to its end
  const tile = page.locator('[data-slot="card"]', { has: page.getByRole('button', { name: 'Export Ranked by metric' }) }).first()
  expect(await tile.evaluate((el) => document.getAnimations().filter((a) => !(a instanceof CSSAnimation) && el.contains((a.effect as KeyframeEffect | null)?.target ?? null)).length)).toBe(0)
})

test('Explore: a new chart enters, and a change to it moves its marks instead of replaying the entrance', async ({ page }) => {
  await motionOn(page)
  await open(page)
  await page.hover('[data-sidebar=sidebar]')
  await page.getByRole('tab', { name: 'Explore' }).first().click()
  await expect(page.locator('.xb .tbl tbody tr').first()).toBeVisible({ timeout: 60_000 })
  await page.getByRole('button', { name: /(Create|Add) chart/ }).click()
  const place = async (field: string, shelf: string) => {
    await page.locator('.xb .fchip', { hasText: field }).first().click()
    await page.locator('.xb .sp', { hasText: shelf }).getByRole('button', { name: new RegExp(`Place ${field}`) }).click()
  }
  await reset(page)
  await place('scenario', 'X axis')
  await place('auPkTotal', 'Y axis')
  await expect(page.locator('.xb svg.plot rect[data-t]').first()).toBeVisible({ timeout: 30_000 })
  // the chart's first drawing grows its bars
  await expect.poll(async () => (await played(page)).some((p) => p.tag === 'rect' && /^scale[XY]\(0\)/.test(String(p.first.transform))), { timeout: 10_000 }).toBe(true)
  await expect.poll(() => chartAnimations(page), { timeout: 10_000 }).toBe(0)
  await reset(page)
  await place('scenario', 'Color')
  await expect.poll(async () => (await played(page)).length, { timeout: 15_000 }).toBeGreaterThan(0)
  expect((await played(page)).some((p) => /^scale[XY]\(0\)/.test(String(p.first.transform ?? '')))).toBe(false)
})
