import { defineConfig, devices } from '@playwright/test'

// Real-browser integration tests for the boot sequence — Web Worker +
// DuckDB-WASM + Parquet fetch + URL params, per research.md §1 (jsdom can't
// faithfully exercise these). Fixture Parquet data is copied into public/
// by globalSetup and removed by globalTeardown so it never pollutes the
// production public/ tree (see tests/global-setup.js).
// Specs written for the redesign (they assert on the Corridor Pro demo content).
const REAL_SPECS = ['**/realDemo.spec.ts', '**/layout*.spec.ts', '**/aiChat.spec.ts', '**/exploreBuilder*.spec.ts']
// 070-demo-build-flag: a normal build (no demo, no deployment folder), served by scripts/serve-first-run.ts on 5196.
const FIRST_RUN_SPECS = ['**/firstRun.spec.ts']
// The published demo as visitors get it (no WFTDM_DEMO), on 5195.
const PUBLIC_SPECS = ['**/aiDemo.spec.ts']
const REDESIGN_SPECS = [
  '**/chart*.spec.ts',
  '**/settingsRedesign.spec.ts',
]

export default defineConfig({
  testDir: 'tests/integration',
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  // Two workers: the default (half the cores) crowds DuckDB-WASM and the map specs enough to time out dozens of tests
  // that pass on their own. `--workers=1` is the slowest, most deterministic option.
  workers: 2,
  reporter: 'list',
  globalSetup: './tests/global-setup.js',
  globalTeardown: './tests/global-teardown.js',
  use: {
    // 127.0.0.1, not 'localhost' — 009-scenario-manager's
    // isLocalDeployment() correctly implements project-docs/SPEC.md's own
    // documented `hostname === 'localhost'` LOCAL/WEB deployment check
    // (gating the "Load Local Scenario" control to WEB mode only), and
    // this dev server is a test harness, not the wftdm-dashboard
    // serve/here local-server mode that check is actually about — the two
    // need to be honestly distinguishable at the hostname level, not just
    // in intent. Found and fixed here (not by weakening the production
    // check) when 009's own new integration spec's first run couldn't
    // find its trigger button at all: every prior spec ran on literal
    // 'localhost' with no code caring about hostname yet, so this was
    // never a problem before this feature introduced the first
    // hostname-sensitive behavior in the whole suite.
    baseURL: 'http://127.0.0.1:5199/APP-wftdm-dashboard/',
  },
  // Two dev servers (see scripts/viteLegacyDemoPlugin.ts): the redesign specs run against the synthetic Corridor Pro
  // dataset (5198, WFTDM_DEMO=synthetic); the older specs, written against the ActivitySim example panels, run against
  // the pre-redesign pages for the real runs (5199, WFTDM_DEMO=legacy, tests/fixtures/legacy-demo).
  webServer: [
    {
      command: 'npx vite --port 5195 --strictPort --host 127.0.0.1',
      url: 'http://127.0.0.1:5195/APP-wftdm-dashboard/',
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      command: 'npx vite --port 5199 --strictPort --host 127.0.0.1',
      env: { WFTDM_DEMO: 'legacy' },
      url: 'http://127.0.0.1:5199/APP-wftdm-dashboard/',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npx vite --port 5198 --strictPort --host 127.0.0.1',
      env: { WFTDM_DEMO: 'synthetic' },
      url: 'http://127.0.0.1:5198/APP-wftdm-dashboard/',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npx vite --port 5197 --strictPort --host 127.0.0.1',
      env: { WFTDM_DEMO: 'mtc' },
      url: 'http://127.0.0.1:5197/APP-wftdm-dashboard/',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npx vite-node scripts/serve-first-run.ts',
      url: 'http://127.0.0.1:5196/APP-wftdm-dashboard/',
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
  ],
  projects: [
    {
      name: 'public',
      testMatch: PUBLIC_SPECS,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5195/APP-wftdm-dashboard/' },
    },
    {
      name: 'chromium',
      testIgnore: [...REDESIGN_SPECS, ...REAL_SPECS, ...FIRST_RUN_SPECS, ...PUBLIC_SPECS],
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'redesign',
      testMatch: REDESIGN_SPECS,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5198/APP-wftdm-dashboard/' },
    },
    {
      name: 'firstrun',
      testMatch: FIRST_RUN_SPECS,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5196/APP-wftdm-dashboard/' },
    },
    {
      name: 'real',
      testMatch: REAL_SPECS,
      use: { ...devices['Desktop Chrome'], baseURL: 'http://127.0.0.1:5197/APP-wftdm-dashboard/' },
    },
  ],
})
