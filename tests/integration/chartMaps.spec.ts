import { test, expect, type Page } from '@playwright/test'
import type { WftdmDebugHook } from '../../src/main.tsx'
import { chooseView } from './_views'

declare global {
  interface Window {
    __wftdm?: WftdmDebugHook
    __glStats?: { created: number; lost: number }
  }
}

type TestMap = {
  map: {
    getCenter(): { lng: number; lat: number }
    getZoom(): number
    project(p: [number, number]): { x: number; y: number }
    getCanvas(): HTMLCanvasElement
    getPaintProperty(layer: string, prop: string): unknown
    getFilter(layer: string): unknown
  }
}

// 063 redesign P8: the zone-map kinds (Values, Difference, Swipe) in the Summary tile "Where transit grows", the
// side-by-side grid with its linked camera, synced hover and paging, and the basemap choice. The maps are MapLibre
// instances exposed for tests as window.__wfzMaps.

const TILE = 'Where transit grows'
const STATE_PATH = '/APP-wftdm-dashboard/src/state/basemapState.ts'

async function boot(page: Page) {
  // count WebGL contexts created and lost (a leaked map would show up as lost contexts or console warnings)
  await page.addInitScript(() => {
    const stats = { created: 0, lost: 0 }
    window.__glStats = stats
    const orig = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      if (type === 'webgl' || type === 'webgl2') {
        if (!(this as unknown as { __counted?: boolean }).__counted) {
          ;(this as unknown as { __counted?: boolean }).__counted = true
          stats.created++
          this.addEventListener('webglcontextlost', () => stats.lost++)
        }
      }
      return (orig as (...a: unknown[]) => unknown).call(this, type, ...rest)
    } as typeof orig
  })
  await page.goto('/')
  await page.waitForFunction(() => window.__wftdm !== undefined, null, { timeout: 60_000 })
  await page.waitForSelector('.wfz-map canvas', { timeout: 120_000 })
}

const tileBody = (page: Page) => page.getByTestId('row_zones_flows_compare')
const tileTitle = (page: Page) => page.getByText(TILE, { exact: true }).first()
const tileCard = (page: Page) => page.locator(`[data-export-title="${TILE}"]`).first()

async function liveMaps(page: Page): Promise<number> {
  return page.evaluate(() => [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])].length)
}

async function cameras(page: Page) {
  return page.evaluate(() =>
    [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])].map(({ map }) => {
      const c = map.getCenter()
      return { lng: +c.lng.toFixed(5), lat: +c.lat.toFixed(5), zoom: +map.getZoom().toFixed(4) }
    }),
  )
}

/** Page coordinates of the centre of map `i` (a point inside the zone strip). */
async function mapCentre(page: Page, i: number) {
  return page.evaluate((idx) => {
    const { map } = [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])][idx]
    const c = map.getCenter()
    const p = map.project([c.lng, c.lat])
    const r = map.getCanvas().getBoundingClientRect()
    return { x: r.left + p.x, y: r.top + p.y }
  }, i)
}

/** Moves the pointer over the centre of map `i` until a zone answers (the map may still be drawing). */
async function hoverZone(page: Page, i = 0) {
  await expect
    .poll(
      async () => {
        const c = await mapCentre(page, i)
        await page.mouse.move(c.x - 40, c.y + 20)
        await page.mouse.move(c.x, c.y, { steps: 5 })
        // the opacity it was set to, not the computed one, which is partway through its short fade right after a move
        return page.evaluate(() => document.querySelector<HTMLElement>('.wf-tip')?.style.opacity || '0')
      },
      { timeout: 15_000, intervals: [300, 500, 800] },
    )
    .toBe('1')
}

test.describe('zone maps', () => {
  test.setTimeout(240_000)

  test('side by side: one camera, one synced tooltip, 80% zones, shared controls', async ({ page }) => {
    const warnings: string[] = []
    page.on('console', (m) => {
      if (/too many active webgl contexts|context lost|webgl context/i.test(m.text())) warnings.push(m.text())
    })
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()

    const n = await liveMaps(page)
    expect(n).toBeGreaterThanOrEqual(2)
    expect(n).toBeLessThanOrEqual(4)
    // every map has its own controls, inside the map; the chain button (linked) is in the reference cell's only
    await expect(page.locator('.wf-multi .wfz-ctl:not(.wfz-link)')).toHaveCount(n)
    await expect(page.locator('.wf-multi .wfz-chip')).toHaveCount(0)
    const link = page.locator('.wf-multi .wfz-link .link')
    await expect(link).toHaveCount(1)
    await expect(link).toHaveAttribute('aria-label', 'Zoom and pan are linked')
    await expect(link).toHaveAttribute('aria-pressed', 'true')
    const refCtl = (await page.locator('.wf-multi .wfz-link').boundingBox())!
    const mapBox = (await page.locator('.wf-multi .wfz-map').first().boundingBox())!
    expect(refCtl.y).toBeGreaterThanOrEqual(mapBox.y)
    expect(refCtl.x + refCtl.width).toBeLessThanOrEqual(mapBox.x + mapBox.width + 1)
    // the chain button is its own group (under the zoom group, or beside it on a short map), never overlapping it, so
    // + / - / reset are in the same place in every map
    const refZoom = (await page.locator('.wf-multi .wfz-ctl:not(.wfz-link)').first().boundingBox())!
    expect(refCtl.y >= refZoom.y + refZoom.height || refCtl.x + refCtl.width <= refZoom.x).toBe(true)
    // one colour key for the grid, bottom-left in the reference map, above the attribution
    const key = page.locator('.wf-multi .wfz-legend')
    await expect(key).toHaveCount(1)
    await expect(key).toContainText('transit share')
    const keyBox = (await key.boundingBox())!
    expect(keyBox.x).toBeGreaterThanOrEqual(mapBox.x)
    expect(keyBox.x + keyBox.width).toBeLessThan(refZoom.x)
    expect(keyBox.y + keyBox.height).toBeLessThanOrEqual(mapBox.y + mapBox.height)

    // the camera of every cell is the same, and a wheel on one moves all. The grid picks its columns once it has measured
    // the tile, so the maps may still be resizing and refitting their bounds: wait until the cameras hold still first.
    let last = ''
    await expect
      .poll(async () => {
        const now = JSON.stringify(await cameras(page))
        const still = now === last
        last = now
        return still
      }, { timeout: 15_000, intervals: [500] })
      .toBe(true)
    let cams = await cameras(page)
    expect(new Set(cams.map((c) => JSON.stringify(c))).size).toBe(1)
    const zoom0 = cams[0].zoom
    const c = await mapCentre(page, 0)
    await page.mouse.move(c.x, c.y)
    await page.mouse.wheel(0, -400)
    await expect.poll(async () => (await cameras(page))[0].zoom, { timeout: 8000 }).toBeGreaterThan(zoom0)
    await page.waitForTimeout(500)
    cams = await cameras(page)
    expect(new Set(cams.map((m) => JSON.stringify(m))).size).toBe(1)

    // while linked, any map's + zooms them all
    const z1 = cams[0].zoom
    await page.locator('.wf-multi .wfz-ctl:not(.wfz-link)').nth(1).getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(async () => (await cameras(page)).every((m) => m.zoom > z1), { timeout: 8000 }).toBe(true)
    await page.waitForTimeout(500)
    expect(new Set((await cameras(page)).map((m) => JSON.stringify(m))).size).toBe(1)

    // unlinked (a broken chain), a wheel on one map moves that map only; linking again puts them back together
    await link.click()
    await expect(link).toHaveAttribute('aria-label', 'Zoom and pan are separate')
    await expect(link).toHaveAttribute('aria-pressed', 'false')
    const z2 = (await cameras(page))[1].zoom
    const c0 = await mapCentre(page, 0)
    await page.mouse.move(c0.x, c0.y)
    await page.mouse.wheel(0, -400)
    await expect.poll(async () => (await cameras(page))[0].zoom, { timeout: 8000 }).toBeGreaterThan(z2)
    await page.waitForTimeout(500)
    expect((await cameras(page))[1].zoom).toBe(z2)
    // and a map's own + moves that map only
    const z0 = (await cameras(page))[0].zoom
    await page.locator('.wf-multi .wfz-ctl:not(.wfz-link)').nth(1).getByRole('button', { name: 'Zoom in' }).click()
    await expect.poll(async () => (await cameras(page))[1].zoom, { timeout: 8000 }).toBeGreaterThan(z2)
    await page.waitForTimeout(500)
    expect((await cameras(page))[0].zoom).toBe(z0)
    await link.click()
    await expect.poll(async () => new Set((await cameras(page)).map((m) => JSON.stringify(m))).size, { timeout: 8000 }).toBe(1)

    // the maps rotate (linked, all together) and each control group's compass turns them back to north
    const bearings = () =>
      page.evaluate(() => [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])].map(({ map }) => Math.round((map as unknown as { getBearing(): number }).getBearing())))
    await page.evaluate(() => {
      const first = [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])][0]
      ;(first.map as unknown as { setBearing(b: number): void }).setBearing(40)
    })
    await expect.poll(bearings).toEqual(new Array(n).fill(40))
    await page.locator('.wf-multi .wfz-ctl:not(.wfz-link)').first().getByRole('button', { name: 'Reset bearing to north' }).click()
    await expect.poll(bearings, { timeout: 8000 }).toEqual(new Array(n).fill(0))

    // hover a zone: ONE tooltip with every scenario, and the same zone outlined in every cell
    // the second map: in a short cell the reference map's middle is under its colour key
    await hoverZone(page, 1)
    const tip = page.locator('.wf-tip')
    await expect(tip).toContainText('TAZ')
    await expect(tip.locator('.tt-r')).toHaveCount(n)
    await expect(tip.locator('.tt-r.b')).toContainText('reference')
    await expect(page.locator('.wf-tip')).toHaveCount(1)

    // zones are 80% opaque over a real basemap, fully opaque on a blank one
    const opacities = await page.evaluate(() => [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])].map(({ map }) => map.getPaintProperty('wfz-fill', 'fill-opacity')))
    expect(opacities.every((o) => o === 0.8 || o === 1)).toBe(true)

    // leaving the grid hides the tooltip
    await page.mouse.move(5, 5)
    await expect(tip).toHaveCSS('opacity', '0')
    expect(warnings).toEqual([])
  })

  test('paging disposes the old maps: never more than 4 live, no leaked WebGL contexts', async ({ page }) => {
    const warnings: string[] = []
    page.on('console', (m) => {
      if (/too many active webgl contexts|context lost|webgl context/i.test(m.text())) warnings.push(m.text())
    })
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    // five scenarios: the reference plus four others (two pages of 3)
    await page.evaluate(() => {
      const cs = window.__wftdm!.compareState
      cs.toggleCompareMember('express-bus')
      cs.toggleCompareMember('brt-corridor')
    })
    await expect(tileBody(page).getByRole('button', { name: 'Next scenarios' })).toBeVisible({ timeout: 30_000 })
    await expect.poll(() => liveMaps(page), { timeout: 30_000 }).toBe(4)

    // pan/zoom, then page: the camera survives and the count stays at most 4
    const c = await mapCentre(page, 0)
    await page.mouse.move(c.x, c.y)
    await page.mouse.wheel(0, -500)
    await page.waitForTimeout(800)
    const before = (await cameras(page))[0]
    const created0 = await page.evaluate(() => window.__glStats!.created)

    for (let i = 0; i < 4; i++) {
      await tileBody(page).getByRole('button', { name: i % 2 === 0 ? 'Next scenarios' : 'Previous scenarios' }).click()
      await page.waitForTimeout(1500)
      expect(await liveMaps(page)).toBeLessThanOrEqual(4)
    }
    const after = await cameras(page)
    expect(new Set(after.map((m) => JSON.stringify(m))).size).toBe(1)
    expect(Math.abs(after[0].zoom - before.zoom)).toBeLessThan(0.01)
    expect(Math.abs(after[0].lng - before.lng)).toBeLessThan(0.001)
    const stats = await page.evaluate(() => ({ ...window.__glStats! }))
    expect(stats.created).toBeGreaterThan(created0) // new pages did create maps
    // map.remove() deliberately loses its context, so lost events count disposals: live contexts = created - lost
    expect(stats.created - stats.lost).toBeLessThanOrEqual(4)
    expect(stats.lost).toBeGreaterThan(0)
    expect(warnings).toEqual([])
  })

  test('the opacity slider fades every side-by-side map and stays put', async ({ page }) => {
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    const fills = () => page.evaluate(() => [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])].map(({ map }) => map.getPaintProperty('wfz-fill', 'fill-opacity')))
    const slider = page.locator('[data-chart-kind="zone-map"] .wfz-legend').getByRole('slider', { name: 'Layer opacity' })
    await expect(slider).toHaveCount(1)
    await slider.focus()
    await slider.press('Home')
    await expect.poll(async () => [...new Set(await fills())], { timeout: 30_000 }).toEqual([0.2])
    await expect(slider).toBeFocused()
    await slider.press('ArrowRight')
    await expect.poll(async () => [...new Set(await fills())]).toEqual([0.25])
  })

  test('a class of the key hides its zones in every side-by-side map, and Reset brings them back', async ({ page }) => {
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    const filters = () => page.evaluate(() => [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])].map(({ map }) => JSON.stringify(map.getFilter('wfz-fill') ?? null)))
    const key = page.locator('[data-chart-kind="zone-map"] .wfz-legend')
    const classes = key.getByRole('group').getByRole('button')
    await expect(classes).toHaveCount(6)
    const reset = key.getByRole('button', { name: 'Reset', includeHidden: true })
    await expect(reset).toBeHidden()
    await classes.first().focus()
    await page.keyboard.press('Enter')
    await expect(classes.first()).toHaveAttribute('aria-pressed', 'false')
    await expect(classes.first()).toBeFocused()
    const n = await liveMaps(page)
    const hidden = JSON.stringify(['!', ['in', ['get', 'cls'], ['literal', [0]]]])
    await expect.poll(filters, { timeout: 30_000 }).toEqual(new Array(n).fill(hidden))

    // the choice survives a basemap change
    await page.evaluate(async (path) => {
      const mod = await import(/* @vite-ignore */ path)
      mod.setGlobalBasemap('totally-made-up-preset')
    }, STATE_PATH)
    await page.waitForTimeout(1500)
    expect(await filters()).toEqual(new Array(n).fill(hidden))

    // and paging: the new maps start with it (five scenarios are two pages)
    await page.evaluate(() => {
      const cs = window.__wftdm!.compareState
      cs.toggleCompareMember('express-bus')
      cs.toggleCompareMember('brt-corridor')
    })
    await tileBody(page).getByRole('button', { name: 'Next scenarios' }).click({ timeout: 30_000 })
    await expect.poll(async () => [...new Set(await filters())], { timeout: 30_000 }).toEqual([hidden])

    await reset.click()
    await expect(classes.first()).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(async () => [...new Set(await filters())]).toEqual(['null'])

    // the swipe map has the same key, over both of its maps
    await chooseView(page, tileCard(page), 'Swipe')
    const swipe = page.locator('[data-chart-kind="zone-swipe-map"] .wfz-legend')
    await swipe.getByRole('group').getByRole('button').nth(1).click({ timeout: 60_000 })
    await expect.poll(filters, { timeout: 30_000 }).toEqual(new Array(2).fill(JSON.stringify(['!', ['in', ['get', 'cls'], ['literal', [1]]]])))
  })

  test('values with Compare switched to one at a time has its own control group and caption', async ({ page }) => {
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    await page.getByText('One at a time').click()
    await expect.poll(() => liveMaps(page), { timeout: 30_000 }).toBe(1)
    await expect(page.locator('[data-chart-kind="zone-map"] .wfz-ctl')).toBeVisible()
    await expect(page.locator('[data-chart-kind="zone-map"] .wfz-chip')).toBeVisible()
    await expect(page.locator('[data-chart-kind="zone-map"] .wfz-legend')).toContainText('14%+')
    await hoverZone(page)
    await expect(page.locator('.wf-tip')).toContainText('Transit share')
    await expect(page.locator('.wf-tip')).toContainText('Residents')
  })

  test('difference map: diverging legend and a caption naming the reference', async ({ page }) => {
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    await chooseView(page, tileCard(page), 'Difference')
    const el = page.locator('[data-chart-kind="zone-diff-map"]')
    await expect(el.locator('canvas').first()).toBeVisible({ timeout: 60_000 })
    // one map per compared scenario besides the reference, each captioned against it
    await expect(el.locator('.wfz-chip')).toHaveCount(2)
    for (const chip of await el.locator('.wfz-chip').all()) await expect(chip).toContainText(' minus ')
    await expect(el.locator('.wfz-legend').first()).toContainText('pts')
    await expect(el.locator('.wfz-legend').first()).toContainText('0')
    // one shared scale: both legends carry the same limits
    await expect.poll(async () => new Set(await el.locator('.wfz-legend').allTextContents()).size).toBe(1)
    await el.locator('canvas').first().scrollIntoViewIfNeeded()
    await hoverZone(page)
    await expect(page.locator('.wf-tip')).toContainText('Change vs')
    expect(await liveMaps(page)).toBe(2)
  })

  test('swipe map: slider role, arrow keys move it 24px, clamped 24px from the edges', async ({ page }) => {
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    await chooseView(page, tileCard(page), 'Swipe')
    const el = page.locator('[data-chart-kind="zone-swipe-map"]')
    const handle = el.getByRole('slider', { name: 'Swipe between scenarios' })
    await expect(handle).toBeVisible({ timeout: 60_000 })
    await expect.poll(() => liveMaps(page), { timeout: 30_000 }).toBe(2)
    const x = async () => (await handle.boundingBox())!.x + 14
    const box = (await el.boundingBox())!
    const x0 = await x()
    expect(Math.abs(x0 - (box.x + box.width / 2))).toBeLessThan(2)
    await handle.focus()
    await page.keyboard.press('ArrowRight')
    expect(Math.round((await x()) - x0)).toBe(24)
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowLeft')
    expect(Math.round(x0 - (await x()))).toBe(24)
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowLeft')
    expect(Math.round((await x()) - box.x)).toBe(24)
    for (let i = 0; i < 120; i++) await page.keyboard.press('ArrowRight')
    expect(Math.round(box.x + box.width - (await x()))).toBe(24)

    // dragging the divider does not pan the map
    const before = (await cameras(page))[0]
    const h = (await handle.boundingBox())!
    await page.mouse.move(h.x + 14, h.y + h.height / 2)
    await page.mouse.down()
    await page.mouse.move(h.x - 150, h.y + h.height / 2, { steps: 8 })
    await page.mouse.up()
    const after = (await cameras(page))[0]
    expect(after).toEqual(before)
    expect(Math.round(box.x + box.width - (await x()))).toBeGreaterThan(100)
    // the two maps share one camera
    const both = await cameras(page)
    expect(JSON.stringify(both[0])).toBe(JSON.stringify(both[1]))
    // wheel zooms both
    const c = await mapCentre(page, 0)
    await page.mouse.move(c.x, c.y)
    await page.mouse.wheel(0, -400)
    await page.waitForTimeout(800)
    const z = await cameras(page)
    expect(z[0].zoom).toBeGreaterThan(before.zoom)
    expect(JSON.stringify(z[0])).toBe(JSON.stringify(z[1]))
  })

  test('the Basemap choice applies to the zone maps; switching view disposes the maps', async ({ page }) => {
    await boot(page)
    await tileTitle(page).scrollIntoViewIfNeeded()
    await page.getByText('One at a time').click()
    await expect.poll(() => liveMaps(page), { timeout: 30_000 }).toBe(1)
    const opacity = () => page.evaluate(() => [...((window as unknown as { __wfzMaps?: Set<TestMap> }).__wfzMaps ?? [])][0].map.getPaintProperty('wfz-fill', 'fill-opacity'))
    // a preset that cannot resolve falls back to a blank style: no tiles, zones fully opaque
    await page.evaluate(async (path) => {
      const mod = await import(/* @vite-ignore */ path)
      mod.setGlobalBasemap('totally-made-up-preset')
    }, STATE_PATH)
    await expect.poll(opacity, { timeout: 20_000 }).toBe(1)
    // and back to the default basemap (online) brings the 80% zones back
    await page.evaluate(async (path) => {
      const mod = await import(/* @vite-ignore */ path)
      mod.clearGlobalBasemap()
      mod.setGlobalBasemap('openfreemap-positron')
    }, STATE_PATH)
    const back = await expect
      .poll(opacity, { timeout: 25_000 })
      .toBe(0.8)
      .then(
        () => true,
        () => false,
      )
    test.info().annotations.push({ type: 'basemap-online', description: String(back) })

    // switching the view tears the map down (no leaked WebGL contexts)
    await chooseView(page, tileCard(page), 'Swipe')
    await expect.poll(() => liveMaps(page), { timeout: 30_000 }).toBe(2)
    await chooseView(page, tileCard(page), 'Values')
    await expect.poll(() => liveMaps(page), { timeout: 30_000 }).toBeLessThanOrEqual(1)
  })
})
