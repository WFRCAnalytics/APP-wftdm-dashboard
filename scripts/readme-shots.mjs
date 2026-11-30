// The README's screenshot: the Summary page caught halfway through switching from the dark to the light theme.
//
// The theme switch is a View Transition (src/services/themeTransition.ts): the light theme spreads as a circle from the theme
// button. A screenshot timed by the clock would catch it somewhere different on every run, so this script pauses the
// transition and sets it to a fixed point (PROGRESS) before taking the picture: the same frame every time.
//
// Usage:
//   npm run readme:shots                 # starts its own Vite dev server on the current checkout
//   node scripts/readme-shots.mjs [baseUrl]
//
// With no baseUrl the script starts a Vite dev server on 127.0.0.1:5201 (file watcher off: on Windows with Node 26 Vite's
// watcher can throw EBUSY) and stops it at the end, so the picture shows the UI of the branch you are on. Pass a baseUrl to
// use a server you already run, or the deployed site.
//
// Output: .github/images/dashboard-theme-transition.png (committed; used by README.md). Not under public/ (copied into every
// build) or docs/ (emptied by `npm run build:pages`).
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const givenUrl = process.argv[2]
const baseUrl = givenUrl ?? 'http://127.0.0.1:5201/APP-wftdm-dashboard/'
const out = resolve('.github/images/dashboard-theme-transition.png')
const viewport = { width: 1440, height: 900 }
/** How far through the wave the picture is taken, 0..1 of its duration. */
const PROGRESS = 0.5

mkdirSync(resolve('.github/images'), { recursive: true })

let server = null
if (!givenUrl) {
  server = await createServer({ logLevel: 'warn', server: { host: '127.0.0.1', port: 5201, strictPort: true, watch: null } })
  await server.listen()
}

const browser = await chromium.launch()
try {
  // the OS says dark, so the page opens dark ("System"); one press of the theme button switches it to Light
  const context = await browser.newContext({ viewport, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))

  await page.goto(baseUrl)
  await page.waitForFunction(() => document.querySelector('h1') && !document.body.innerText.includes('Connecting to DuckDB'), null, { timeout: 60_000 })
  // every tile drawn: no loading placeholder left
  await page.waitForFunction(() => document.querySelectorAll('.animate-pulse').length === 0, null, { timeout: 60_000 })
  await page.waitForTimeout(2000)
  // notices ("Scenarios loaded") are not part of the picture
  await page.addStyleTag({ content: '[data-sonner-toaster] { display: none !important; }' })
  if (!(await page.evaluate(() => document.documentElement.classList.contains('dark')))) throw new Error('the page did not open in the dark theme')

  const button = page.locator('[data-sidebar="sidebar"] button[aria-label^="Theme:"]').first()
  await button.click()
  // the wave is running: hold every part of the transition at the chosen point
  await page.waitForFunction(() => document.getAnimations().some((a) => a.effect?.pseudoElement === '::view-transition-new(root)'), null, { timeout: 5_000 })
  await page.evaluate((progress) => {
    for (const a of document.getAnimations()) {
      if (!a.effect?.pseudoElement?.startsWith('::view-transition')) continue
      a.pause()
      a.currentTime = (a.effect.getTiming().duration || 0) * progress
    }
  }, PROGRESS)
  await page.mouse.move(viewport.width / 2, 4)
  await page.waitForTimeout(200)
  await page.screenshot({ path: out })
  console.log(`${out}${errors.length ? `\n${errors.length} page errors:\n  ${errors.slice(0, 5).join('\n  ')}` : ''}`)
  await context.close()
} finally {
  await browser.close()
  if (server) await server.close()
}
