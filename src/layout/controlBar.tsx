import { useMemo, useSyncExternalStore } from 'react'

import { below } from '@/lib/breakpoints'
import { useResolvedView } from '@/hooks/useViewContext'
import { useScenarioList } from '@/hooks/useScenarioList'
import { Segmented } from '@/components/ui/segmented'
import { ScenarioPicker } from '@/layout/scenarioPicker'
import { YearControl } from '@/layout/yearControl'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { scenarioGroupOf, runKindOf, viewManifest } from '@/services/runResolution'
import { independentScenarioGroups } from '@/services/viewContext'
import {
  getDeployment,
  getState,
  setCompare,
  setDisplay,
  setYear,
  subscribe,
  type DisplayMode,
} from '@/state/compareState'
import { cn } from '@/lib/utils'

// The pinned control bar (project-docs/redesign/02-layout-and-components.md §1.2): Year, Focus, the Compare toggle, the
// scenario picker, Reference and Show. Each hides itself when it does not apply (one year, one scenario, Compare off).

/** The Compare switch: in the control bar, or in the page's scenario list (`compact`). */
export function CompareToggle({ on, onChange, compact = false }: { on: boolean; onChange: (on: boolean) => void; compact?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label="Compare"
      data-testid="control-compare"
      onClick={() => onChange(!on)}
      className={cn(
        // concentric: the track sits as far from the pill's left edge as from its top (1px border + padding = (height - 20px) / 2)
        'inline-flex shrink-0 items-center gap-2.5 rounded-full border pr-3.5 font-body text-sm font-medium',
        compact ? 'h-8 pl-1.25 text-meta' : 'h-9.5 pl-2',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-text)]',
        on
          ? 'border-[var(--brand)] bg-[color-mix(in_srgb,var(--brand)_24%,transparent)] text-[var(--ink)]'
          : 'border-[var(--glass-line)] bg-transparent text-[var(--mute)] hover:text-[var(--ink)]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative h-5 w-8.5 shrink-0 rounded-full transition-colors',
          on ? 'bg-[var(--brand)]' : 'bg-[color-mix(in_srgb,var(--ink)_18%,transparent)]',
        )}
      >
        <span
          className={cn(
            'absolute left-0.5 top-0.5 size-4 rounded-full transition-transform',
            on ? 'translate-x-3.5 bg-[var(--primary-foreground)]' : 'bg-[var(--ink)]',
          )}
        />
      </span>
      Compare
    </button>
  )
}

/** `scenariosElsewhere`: the page lists the scenarios (layout/scenarioList.tsx), so the bar leaves out the Scenarios chip and Compare. */
export function ControlBar({ scenariosElsewhere = false }: { scenariosElsewhere?: boolean } = {}) {
  const view = useResolvedView()
  const runs = useScenarioList()
  const deployment = useSyncExternalStore(subscribe, getDeployment)

  // One entry per scenario group; its label is the current year's run label (or the scenario group's id).
  const { scenarios, rounds } = useMemo(() => {
    const seen = new Set<string>()
    const scenarios: { id: string; label: string }[] = []
    const rounds: { id: string; label: string }[] = []
    for (const run of runs) {
      const id = scenarioGroupOf(run)
      if (seen.has(id)) continue
      const kind = runKindOf(run)
      if (kind === 'observed') continue
      seen.add(id)
      const forYear = runs.find((r) => scenarioGroupOf(r) === id && r.year === view.year) ?? run
      const entry = { id, label: forYear.label ?? id }
      if (kind === 'round') {
        if (view.isBaseYear) rounds.push(entry)
      } else scenarios.push(entry)
    }
    return { scenarios, rounds }
  }, [runs, view.year, view.isBaseYear])

  const compareState = useSyncExternalStore(subscribe, getState)
  const manifest = useMemo(() => viewManifest(), [runs, view.year])
  const independent = independentScenarioGroups(manifest.runs)
  // the model year is always shown: a control with several years, a plain pill with one
  const showYear = deployment.years.length > 0 || Number.isFinite(view.year)
  const showFocus = scenarios.length + rounds.length > 1
  const showCompare = independent.length >= 2
  // a hook, so it stays above the early return: the bar appears and disappears as scenarios come and go
  const showShort = useMediaQuery(below('wider'))
  if (!showYear && !showFocus && !showCompare) return null

  const compareOn = showCompare && compareState.compare

  // One row in every state (project-docs/redesign/10-toolbar-layout-export-proposal.md section A): Year, the Scenarios
  // chip (focus, compared, reference), Show (greyed out while Compare is off) and the Compare toggle, right-most. Nothing wraps; the chip is the flexible item.
  return (
    <div
      className="glass flex min-w-0 max-w-full origin-top-right flex-nowrap items-center gap-2 rounded-full px-2 py-1.5 max-phone:flex-wrap max-phone:rounded-3xl [animation:control-bar-expand_260ms_cubic-bezier(0.2,0.8,0.2,1)]"
      data-testid="control-bar"
    >
      {showYear && <YearControl years={deployment.years} year={view.year} onChange={setYear} />}
      {showFocus && !scenariosElsewhere && <ScenarioPicker />}
      {showCompare && (
        <Segmented
          size="lg"
          className={cn('h-9.5', !compareOn && 'pointer-events-none opacity-45')}
          label="Show"
          value={compareState.display}
          options={[
            { id: 'val', label: 'Values', disabled: !compareOn },
            { id: 'abs', label: showShort ? 'Δ' : 'Change', disabled: !compareOn },
            { id: 'pct', label: showShort ? '%' : '% change', disabled: !compareOn },
          ]}
          onChange={(v) => setDisplay(v as DisplayMode)}
        />
      )}
      {/* Right-most and always rendered, so the toggle never moves when Compare is switched. */}
      {showCompare && !scenariosElsewhere && <CompareToggle on={compareState.compare} onChange={setCompare} />}
    </div>
  )
}
