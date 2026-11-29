import { useEffect, useMemo, useState } from 'react'
import { below } from '@/lib/breakpoints'
import { LayoutDashboard } from 'lucide-react'

import { landingIndex, settingValue } from '@/config'
import { getSiteSettings } from '@/state/siteSettings'
import { getActiveSection } from '@/state/layoutState'
import { addProblems } from '@/state/configProblems'
import { assignSlugs, slugCollisions, buildHash, parseHash, replaceAddress, setCurrentSlug } from '@/state/routeState'

import { cn } from '@/lib/utils'

import { AssistantButton, ChatHost } from '@/layout/chat/chatLauncher'
import { ConfigNotice } from '@/layout/configNotice'
import { ControlBar } from '@/layout/controlBar'
import { DashboardRenderer } from '@/layout/dashboardRenderer'
import { findFullPagePanel } from '@/layout/dashboardLayout'
import { FloatingNav } from '@/layout/floatingNav'
import { PageHeader } from '@/layout/pageHeader'
import { ScenarioList } from '@/layout/scenarioList'
import { PanelEmptyState } from '@/panels/PanelEmptyState'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { useTabsPlan } from '@/hooks/useTabsPlan'
import type { DashboardTabConfig } from '@/layout/types'
import type { DashboardBranding } from '@/services/yamlLoader'

// Top-level app shell (project-docs/redesign/02-layout-and-components.md §1): a floating glass navigation at the left,
// and a main column holding the sticky page header and the active tab. Active-tab selection is local component state,
// not a global store: tab selection is not a cross-cutting filter.
//
// The active tab is tracked by ARRAY INDEX, not by `header.tab` name. main.tsx concatenates two dashboard-config roots
// (a deployer's own and this repo's demo content); if both name their landing tab "Summary", a name lookup would resolve
// to the first match and highlight both. The array never changes after boot, so the index is stable and unique.
/**
 * Where the page lists the compared scenarios (`scenarios.placement`): `rail` in the open left rail, `header` under the page
 * title, `none` for the control bar's Scenarios chip alone (the picker setting, mobile, or rail-only with the rail collapsed).
 */
export function scenarioListPlace(setting: string, s: { pinned: boolean; mobile: boolean; chromeless: boolean }): 'rail' | 'header' | 'none' {
  if (s.mobile || setting === 'picker') return 'none'
  if (s.pinned && (setting === 'auto' || setting === 'rail')) return 'rail'
  if (s.chromeless) return 'none'
  return setting === 'auto' || setting === 'header' ? 'header' : 'none'
}

/** Marks the page while a scenario list is on screen, so tiles leave scenario names out of their keys (charts CSS). */
function ScenarioListFlag({ on }: { on: boolean }) {
  useEffect(() => {
    document.documentElement.dataset.scenarioList = on ? 'on' : 'off'
    return () => {
      delete document.documentElement.dataset.scenarioList
    }
  }, [on])
  return null
}

export function Shell({
  dashboards,
  branding = {},
}: {
  dashboards: DashboardTabConfig[]
  branding?: DashboardBranding
}) {
  const slugs = useMemo(() => assignSlugs(dashboards.map((d) => d.header)), [dashboards])
  // two pages that resolve to the same address are reported once (the second one gets a suffix)
  useEffect(() => {
    const clashes = slugCollisions(dashboards.map((d) => d.header))
    addProblems(clashes.map((c) => ({ file: 'dashboard-config.yaml', path: 'pages', kind: 'duplicate' as const, message: `pages "${c.tab}" and an earlier page share the address "${c.slug}"; this one is "${c.used}"` })))
  }, [dashboards])
  const indexOfHash = () => {
    const i = slugs.indexOf(parseHash(window.location.hash).page ?? '')
    return i >= 0 ? i : landingIndex(dashboards.map((d) => d.header))
  }
  const [activeIndex, setActiveIndex] = useState(indexOfHash)
  // The slug is read by the section state when it writes the address; set during render so children see it first.
  setCurrentSlug(slugs[activeIndex])
  const changePage = (index: number) => {
    setActiveIndex(index)
    const section = getActiveSection(dashboards[index]?.header.tab ?? '')
    replaceAddress(buildHash(slugs[index], section))
  }
  // a link, or Back/Forward, to another page address
  useEffect(() => {
    const onHash = () => {
      const page = parseHash(window.location.hash).page
      const i = page ? slugs.indexOf(page) : -1
      if (i >= 0) setActiveIndex(i)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [slugs])
  const [menuOpen, setMenuOpen] = useState(false)
  // The nav's labels are pinned open with its toggle. Pinned, the nav is DOCKED: the page's left padding grows by the same
  // amount, so the canvas shrinks to the space that is left instead of sitting under the menu. (A transient keyboard-focus
  // expansion stays an overlay; it never moves the page.) In-memory only, per the no-localStorage rule.
  // nav.start: the rail may start open; the viewer toggles it either way
  const [navPinned, setNavPinned] = useState(() => settingValue('nav.start', { site: getSiteSettings() }) === 'open')
  const tabbed = useTabsPlan(dashboards[activeIndex] ?? dashboards[0]) !== null
  // Below 760px the nav is a sheet opened from the header instead of a fixed rail.
  const mobile = useMediaQuery(below('md'))

  if (dashboards.length === 0) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background">
        <ConfigNotice />
        <PanelEmptyState
          icon={LayoutDashboard}
          message="No dashboards available"
          hint="No dashboard-config files were discovered for this scenario."
        />
      </div>
    )
  }

  const active = dashboards[activeIndex] ?? dashboards[0]
  // `header.full_page` tabs (Explore) are chromeless: no page header, no control bar, no tile chrome.
  // A misconfigured full_page tab (not exactly one panel) falls back to ordinary rendering, header included.
  const chromeless = Boolean(active.header.full_page && findFullPagePanel(active))
  const listAt = scenarioListPlace(String(settingValue('scenarios.placement', { site: getSiteSettings() })), { pinned: navPinned, mobile, chromeless })

  return (
    <div className="relative z-[1] min-h-screen">
      <FloatingNav
        tabs={dashboards}
        activeIndex={activeIndex}
        onTabChange={changePage}
        branding={branding}
        docsPath={chromeless ? undefined : active.header.docs}
        mobile={mobile}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        pinned={navPinned}
        onPinnedChange={setNavPinned}
        scenarioList={listAt === 'rail' ? <ScenarioList orientation="vertical" /> : undefined}
      />
      <ScenarioListFlag on={listAt !== 'none'} />
      {/* A chromeless full-page panel needs a DEFINITE height for its `height: 100%` chain (min-height does not give one). */}
      <main className={cn('flex flex-col', chromeless || tabbed ? 'h-dvh' : 'min-h-screen', tabbed && 'overflow-hidden', !mobile && 'transition-[padding-left] duration-[220ms] ease-out', !mobile && (navPinned ? 'pl-69' : 'pl-24'))}>
        {!chromeless && (
          <PageHeader
            title={active.header.title}
            subtitle={active.header.description}
            onMenu={mobile ? () => setMenuOpen(true) : undefined}
            below={listAt === 'header' ? <ScenarioList orientation="horizontal" /> : undefined}
          >
            <div className="flex min-w-0 max-w-full items-center gap-2.5">
              <ControlBar scenariosElsewhere={listAt !== 'none'} />
              <AssistantButton />
            </div>
          </PageHeader>
        )}
        {chromeless && mobile && (
          <button
            type="button"
            aria-label="Open navigation"
            onClick={() => setMenuOpen(true)}
            className="fixed left-3 top-3 z-header rounded-full border border-[var(--glass-line)] bg-[var(--tile-hi)] px-3 py-2 text-sm text-[var(--ink)]"
          >
            Menu
          </button>
        )}
        {!chromeless && <ConfigNotice />}
        <DashboardRenderer tab={active} />
      </main>
      {chromeless && findFullPagePanel(active)?.type !== 'explore-builder' && <AssistantButton floating />}
      <ChatHost />
    </div>
  )
}
