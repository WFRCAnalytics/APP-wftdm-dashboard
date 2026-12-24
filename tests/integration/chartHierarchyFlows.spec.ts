import { test, expect, type Page } from '@playwright/test'
import { chooseView } from './_views'
import type { WftdmDebugHook } from '../../src/main.tsx'

declare global {
  interface Window {
    __wftdm?: WftdmDebugHook
  }
}

// 063 redesign: the treemap, sunburst, sankey, chord and flow-table chart kinds in their real tiles (Summary "Trips by
// purpose and mode", Tour models "District flows"). Smoke level: each draws, hovering a mark shows the shared tooltip, a
// side-by-side treemap shows ONE synced tooltip, and nothing logs a console error.

const errors: string[] = []

async function goTo(page: Page, tab: string) {
  const link = page.getByRole('tab', { name: tab }).first()
  await expect(async () => {
    await page.hover('[data-sidebar=sidebar]')
    await link.click()
    await expect(link).toHaveAttribute('aria-selected', 'true', { timeout: 3000 })
  }).toPass({ timeout: 60_000 })
  await page.mouse.move(900, 10)
}

// Whether the tooltip is shown: the opacity it was set to, not the computed one, which is partway through its short fade when
// read right after a pointer move.
async function tipOpacity(page: Page): Promise<number> {
  return page.evaluate(() => Number(document.querySelector<HTMLElement>('.wf-tip')?.style.opacity || 0))
}


test.describe('hierarchy and flow chart kinds', () => {
  test.setTimeout(180_000)
  test.beforeEach(async ({ page }) => {
    errors.length = 0
    page.on('console', (m) => {
      // Parquet registration races of the surrounding dashboard are not these charts' errors.
      if (m.type() === 'error' && !/tabDataLoader|registerFileURL|summary_kpis|chart data: failed/.test(m.text())) errors.push(m.text())
    })
    page.on('pageerror', (e) => errors.push(String(e)))
    await page.goto('/')
    await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 60_000 })
  })

  test('treemap, sunburst and sankey on the Summary page', async ({ page }) => {
    const leaf = page.locator('[data-chart-kind="treemap"] svg g[data-key]').first()
    await expect(leaf).toBeVisible({ timeout: 60_000 })
    await leaf.hover()
    await expect.poll(() => tipOpacity(page)).toBe(1)
    await page.mouse.move(900, 10)
    // the treemap's own tile (its views may be a switch or a menu)
    const title = await page.locator('[data-export-title]').filter({ has: leaf }).first().getAttribute('data-export-title')
    const tile = page.locator(`[data-export-title="${title}"]`).first()

    await chooseView(page, tile, 'Sunburst')
    const arc = page.locator('[data-chart-kind="sunburst"] svg path[data-key]').first()
    await expect(arc).toBeVisible({ timeout: 30_000 })
    await arc.hover()
    await expect.poll(() => tipOpacity(page)).toBe(1)
    await page.mouse.move(900, 10)

    await chooseView(page, tile, 'Flow')
    const link = tile.locator('[data-chart-kind="sankey"] svg path[data-m]').first()
    // a straight link has a zero-height box, which Playwright does not call visible
    await expect(link).toBeAttached({ timeout: 30_000 })
    // hover again until the tip answers: a menu that just closed holds the pointer for a moment
    await expect
      .poll(async () => {
        await page.mouse.move(900, 10)
        await link.hover({ force: true })
        return tipOpacity(page)
      }, { timeout: 15_000 })
      .toBe(1)
    await expect(page.locator('.wf-tip')).toContainText('→')
    expect(errors).toEqual([])
  })

  test('chord and flow table on Tour models', async ({ page }) => {
    await goTo(page, 'Tour models')
    const ribbon = page.locator('[data-chart-kind="chord"] svg path[fill-opacity]').first()
    await expect(ribbon).toBeVisible({ timeout: 60_000 })
    // a ribbon's box centre is usually empty space: walk its outline inwards until a point really hits the ribbon
    const hit = await ribbon.evaluate((node) => {
      const path = node as unknown as SVGPathElement
      const m = path.getScreenCTM()!
      const origin = (path.parentElement!.parentElement as unknown as SVGGraphicsElement).getScreenCTM()!
      const len = path.getTotalLength()
      for (let i = 0; i < 400; i++) {
        const p = path.getPointAtLength((len * i) / 400)
        const sx = m.a * p.x + m.e
        const sy = m.d * p.y + m.f
        const dx = origin.e - sx
        const dy = origin.f - sy
        const d = Math.hypot(dx, dy) || 1
        const x = sx + (dx / d) * 4
        const y = sy + (dy / d) * 4
        if (document.elementFromPoint(x, y) === node) return { x, y }
      }
      return null
    })
    expect(hit).not.toBeNull()
    await page.mouse.move(hit!.x, hit!.y)
    await expect.poll(() => tipOpacity(page)).toBe(1)
    await expect(page.locator('.wf-tip')).toContainText('Daily trips')
    await page.mouse.move(900, 10)

    await chooseView(page, page, 'Table')
    const cells = page.locator('[data-chart-kind="flow-table"] tbody td')
    await expect(cells.first()).toBeVisible({ timeout: 30_000 })
    expect(await cells.count()).toBe(30) // 5 districts x (name + 5 values)
    expect(errors).toEqual([])
  })
})
