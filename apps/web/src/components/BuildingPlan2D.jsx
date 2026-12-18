import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useInView } from 'motion/react'
import ErrorBoundary from './ErrorBoundary'
import { useViewerState } from './floorplan/useViewerState'
import { getBuildings } from '../lib/units'
import { getSiteModel, hasSiteModel, reconcileSite, toViewerEntries } from '../lib/siteModel'
import { buildingIndexes, planSelection, unitLabelAt } from '../lib/buildingPlan'

/**
 * One building of a site model, drawn as the live 2D plan: the same top-down
 * view the property page's "View 2D plan" opens, with every other building
 * hidden and the road kept for orientation.
 *
 * It replaces a static floor-plan sheet, which went stale the day a unit
 * sold, and the blank "no floor plan" frame wherever no sheet was published.
 * The colours come from the property's unit data — what the website admin and
 * the Prime tracker sync write — so a unit marked sold or leased there shows
 * as such here on the next page load, with nothing to re-export.
 *
 * Every building the model draws gets its plan, including one drawn only as a
 * shell (Centro Plaza's 1, 3, 4 and 7): the outline still shows where it sits
 * and which way it faces, and the unit list beside it carries the rest. A tap
 * on one of its units is reported through `onSelectUnit(label)` — the page
 * shows that unit's details in place rather than navigating away — and
 * `selectedLabel` is what the plan highlights.
 *
 * `fallback` (the static sheet, or an empty frame) shows only when the plan
 * cannot be drawn: no site model, the building not in it, no WebGL, or the
 * model failing to load. While it can, a "Loading floor plan" placeholder
 * holds the frame until it is drawn.
 */
export default function BuildingPlan2D({
  property,
  buildingLabel,
  selectedLabel = null,
  onSelectUnit,
  fallback = null,
  height = 'h-[420px] sm:h-[480px]',
}) {
  const ref = useRef(null)
  // Started once the plan is near the screen: the model is a few MB, and a
  // visitor who never scrolls to the buildings should not pay for it.
  const near = useInView(ref, { once: true, margin: '300px 0px' })

  const siteModel = getSiteModel(property)
  const buildings = useMemo(() => getBuildings(property), [property])
  const entries = useMemo(() => {
    if (!hasSiteModel(property)) return []
    return toViewerEntries(reconcileSite(siteModel?.meshNames ?? [], buildings, siteModel))
  }, [property, siteModel, buildings])

  const { indexes, meshes, unitCount } = useMemo(() => buildingIndexes(entries, buildingLabel), [entries, buildingLabel])
  const selection = useMemo(
    () => planSelection(entries, buildingLabel, selectedLabel),
    [entries, buildingLabel, selectedLabel],
  )

  const modelUrl = siteModel?.url ?? null
  const usable = Boolean(modelUrl) && indexes.length > 0 && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(modelUrl)
  const viewer = useViewerState(modelUrl)
  const { Viewer, activate, activated, failure } = viewer

  useEffect(() => {
    if (near && usable && !activated && !failure) activate()
  }, [near, usable, activated, failure, activate])

  // Plan only on this page: the viewer's own loading screen talks about a 3D
  // model, so it is hidden below and this one stands in until the plan is drawn.
  const [ready, setReady] = useState(false)

  const onSelect = (index) => {
    const label = unitLabelAt(entries, buildingLabel, index)
    if (label != null) onSelectUnit?.(label)
  }

  const orientation = Number.isFinite(siteModel?.orientation) ? siteModel.orientation : null

  // One placeholder for every wait: before the plan starts, while its code
  // arrives, and while the model is drawn. Over the viewer once it is mounted;
  // standing in for it, at its height, before then.
  const loading = (over) => (
    <div
      className={`pointer-events-none grid place-items-center rounded-2xl border border-[var(--color-line-inv)] bg-charcoal ${
        over ? 'absolute inset-0 z-30' : `relative w-full ${height}`
      }`}
    >
      <div role="status" className="flex w-48 flex-col items-center gap-3 text-center">
        <span className="font-body text-[11px] font-bold uppercase tracking-[0.18em] text-bone-2">Loading floor plan</span>
        <span className="relative h-1 w-full overflow-hidden rounded-full bg-white/10">
          <span className="absolute inset-0 rounded-full bg-accent-soft/70 motion-safe:animate-pulse" />
        </span>
      </div>
    </div>
  )

  return (
    // The info page is a 2D plan and nothing else, so the viewer's 3D switch,
    // its "Loading 3D model" screen and its compass (with the "faces north"
    // line under it) are hidden here, from this wrapper. The shared viewer and
    // the property page keep all three.
    <div
      ref={ref}
      className="relative flex min-w-0 flex-1 flex-col [&_[aria-label^=Compass]]:hidden [&_[aria-label^=Switch]]:hidden [&_.bg-surface-alt:has(>[role=status])]:hidden"
    >
      {!usable || failure ? (
        fallback
      ) : !activated ? (
        loading(false)
      ) : (
        <ErrorBoundary key={viewer.attempt} onError={(error) => viewer.fail(error, 'chunk')}>
          <Suspense fallback={loading(false)}>
            <Viewer
              url={modelUrl}
              siteEntries={entries}
              selection={selection}
              homeIndexes={indexes}
              focusMeshes={meshes}
              isolateFocus
              onSelect={onSelect}
              // Unit numbers where the model has units; the building's own name
              // on a shell, which would otherwise be an unlabelled block.
              labelKinds={unitCount > 0 ? ['unit'] : ['building']}
              fixedZoom
              groundless
              orientation={orientation}
              onError={viewer.fail}
              onModelReady={() => setReady(true)}
              defaultMode="2d"
              height={height}
            />
            {!ready && loading(true)}
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  )
}
