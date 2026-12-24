// Test-only demo content switch for the dev server (WFTDM_DEMO):
//   (unset)     the published demo in public/demo-*
//   mtc         the MTC ActivitySim example runs and their pages (tests/fixtures/mtc-demo), which the specs are written against;
//               legacy and synthetic build on the same runs
//   legacy      the pre-redesign pages for those runs (tests/fixtures/legacy-demo), for the older Playwright specs
//   synthetic   the synthetic Corridor Pro dataset (public/demo-synthetic: 15 scenario groups x 6 years, observed, rounds)
//               and its pages, for the redesign specs; the real ActivitySim runs stay available but hidden
// Everything else is served untouched by Vite (so Parquet range requests keep working).
import { readFileSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const BASE = '/APP-wftdm-dashboard/'

export function legacyDemoPlugin(): Plugin {
  const root = resolve(__dirname, '..')
  const mode = process.env.WFTDM_DEMO ?? (process.env.WFTDM_LEGACY_DEMO === '1' ? 'legacy' : '')
  return {
    name: 'wftdm-demo-content',
    apply: 'serve',
    configureServer(server) {
      if (mode !== 'mtc' && mode !== 'legacy' && mode !== 'synthetic') return
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]
        const query = (req.url ?? '').includes('?') ? `?${(req.url ?? '').split('?')[1]}` : ''
        const send = (body: string, type: string) => {
          res.setHeader('Content-Type', type)
          res.end(body)
        }
        const MTC = 'tests/fixtures/mtc-demo'
        const realManifest = /^\/APP-wftdm-dashboard\/demo-scenarios\/(activitysim-[^/]+)\/manifest\.yaml$/.exec(url)?.[1]

        if (mode === 'legacy') {
          const cfg = url.startsWith(`${BASE}demo-dashboard-config/`) ? url.slice(`${BASE}demo-dashboard-config/`.length) : null
          if (cfg) {
            const file = resolve(root, 'tests/fixtures/legacy-demo/dashboard-config', cfg)
            if (existsSync(file)) return send(readFileSync(file, 'utf8'), cfg.endsWith('.json') ? 'application/json' : 'text/yaml')
          }
          if (url === `${BASE}demo-scenarios/index.json`) {
            return send(readFileSync(resolve(root, 'tests/fixtures/legacy-demo/scenarios-index.json'), 'utf8'), 'application/json')
          }
          if (realManifest) {
            const real = resolve(root, MTC, 'scenarios', realManifest, 'manifest.yaml')
            if (existsSync(real)) {
              return send(readFileSync(real, 'utf8').replace(/^display_name:.*$/m, '').replace(/^hidden: true\s*$/m, ''), 'text/yaml')
            }
          }
          // runs only the synthetic set has (the older multi-year specs use them)
          if (url.startsWith(`${BASE}demo-scenarios/`)) {
            const rel = url.slice(`${BASE}demo-scenarios/`.length)
            if (!existsSync(resolve(root, MTC, 'scenarios', rel)) && existsSync(resolve(root, 'public/demo-synthetic/scenarios', rel))) {
              req.url = `${BASE}demo-synthetic/scenarios/${rel}${query}`
            }
          }
          return serveFixture()
        }

        if (mode === 'mtc') return serveFixture()

        // synthetic
        if (realManifest) {
          const file = resolve(root, MTC, 'scenarios', realManifest, 'manifest.yaml')
          if (existsSync(file)) return send(`${readFileSync(file, 'utf8').replace(/^hidden:.*$/m, '').trimEnd()}\nhidden: true\n`, 'text/yaml')
        }
        if (url.startsWith(`${BASE}demo-dashboard-config/`)) {
          req.url = url.replace(`${BASE}demo-dashboard-config/`, `${BASE}demo-synthetic/dashboard-config/`) + query
        } else if (url.startsWith(`${BASE}demo-scenarios/`)) {
          const rel = url.slice(`${BASE}demo-scenarios/`.length)
          if (existsSync(resolve(root, 'public/demo-synthetic/scenarios', rel))) req.url = `${BASE}demo-synthetic/scenarios/${rel}${query}`
        }
        serveFixture()

        /** Answers a demo-* request from the fixture when it has that file; otherwise Vite serves the request as it is. */
        function serveFixture() {
          const path = (req.url ?? '').split('?')[0]
          if (!path.startsWith(BASE)) return next()
          const rel = path.slice(BASE.length)
          const fixture = rel
            .replace(/^demo-scenarios\//, `${MTC}/scenarios/`)
            .replace(/^demo-dashboard-config\//, `${MTC}/dashboard-config/`)
            .replace(/^demo-geometry\/taz25\.geoparquet$/, `${MTC}/taz25.geoparquet`)
          const file = resolve(root, fixture)
          if (fixture === rel || !existsSync(file)) return next()
          // YAML and JSON are sent as they are (Vite would turn a JSON file outside public/ into a module)
          if (/\.(ya?ml|json)$/.test(rel)) return send(readFileSync(file, 'utf8'), rel.endsWith('.json') ? 'application/json' : 'text/yaml')
          req.url = `${BASE}${fixture}${query}`
          next()
        }
      })
    },
  }
}
