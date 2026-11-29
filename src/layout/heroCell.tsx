import { Suspense, useMemo } from 'react'

import { PanelErrorBoundary } from '@/layout/panelCard'
import type { PanelConfig, ValueBoxPanelConfig } from '@/layout/types'
import { PanelErrorState } from '@/panels/PanelErrorState'
import { HeroCalibration } from '@/panels/HeroCalibration'
import { HeroKpi } from '@/panels/HeroKpi'
import { PanelLoadingState } from '@/panels/PanelLoadingState'
import { registry } from '@/panels/registry'
import { iconComponentFor } from '@/lib/iconComponentFor'

// One cell of the hero KPI band (project-docs/redesign/02-layout-and-components.md section 1.4): a muted label over the
// value panel, cells divided by a hairline. The value panel draws itself in its `_hero` presentation.
/** A value with no gauge, sparkline or baseline trend of its own: the hero draws it from the view context instead. */
export function isPlainKpi(c: ValueBoxPanelConfig): boolean {
  return !c.gauge && !c.sparkline && !c.baseline_trend
}

export function HeroCell({ config }: { config: PanelConfig }) {
  const PanelComponent = registry[config.type]
  // the valuebox `icon:` (a lucide name), drawn in a small tinted square beside the label
  const iconName = config.type === 'valuebox' ? (config as ValueBoxPanelConfig).icon : undefined
  const Icon = iconName ? iconComponentFor(iconName) : undefined
  // one object per config: a fresh spread on every render would make the value panel fetch again whenever the band re-renders
  const heroConfig = useMemo(() => ({ ...(config as object), _hero: true }) as unknown as PanelConfig, [config])
  return (
    <div className="@container min-w-0 border-l border-[var(--line)] px-5 pb-3.5 pt-4 first:border-l-0 max-band:[&:nth-child(n+3)]:border-t max-band:[&:nth-child(3)]:border-l-0 max-band:[&:last-child:nth-child(odd)]:col-span-2">
      <div>
        <div className="flex items-center gap-2">
          {Icon && (
            <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-md bg-[var(--tag-neutral-bg)] text-[var(--brand-text)]">
              <Icon className="size-4" />
            </span>
          )}
          <small className="min-w-0 font-body text-caption font-semibold uppercase tracking-wider text-[var(--mute)]">{config.title}</small>
        </div>
        {/* a plain value (no gauge) follows the focus scenario and shows its delta and sparkline */}
        {config.type === 'valuebox' && (config as ValueBoxPanelConfig).kpi === 'calibration' ? (
          <PanelErrorBoundary panelTitle={config.title}>
            <HeroCalibration config={config as ValueBoxPanelConfig} />
          </PanelErrorBoundary>
        ) : config.type === 'valuebox' && isPlainKpi(config as ValueBoxPanelConfig) ? (
          <PanelErrorBoundary panelTitle={config.title}>
            <HeroKpi config={config as ValueBoxPanelConfig} />
          </PanelErrorBoundary>
        ) : PanelComponent ? (
          <PanelErrorBoundary panelTitle={config.title}>
            <Suspense fallback={<PanelLoadingState height={config.height} config={config} />}>
              <PanelComponent config={heroConfig} />
            </Suspense>
          </PanelErrorBoundary>
        ) : (
          <PanelErrorState message={`Unknown panel type: "${config.type}"`} />
        )}
      </div>
    </div>
  )
}
