import { Suspense, useEffect, useMemo, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useInView } from 'motion/react'
import ErrorBoundary from './ErrorBoundary'
import { useViewerState } from './floorplan/useViewerState'
import { getBuildings, unitPath } from '../lib/units'
import { getSiteModel, hasSiteModel, reconcileSite, toViewerEntries } from '../lib/siteModel'
import { buildingIndexes } from '../lib/buildingPlan'

/**
 * One building of a site model, drawn as the live 2D plan: the same top-down
 * view the property page's "View 2D plan" opens, with every other building
 * hidden.
 *
 * It replaces a static floor-plan sheet, which went stale the day a unit
 * sold. The colours here come from the property's unit data — what the
 * website admin and the Prime tracker sync write — so a unit marked sold or
 * leased there shows as such here on the next page load, with nothing to
 * re-export.
 *
 * `fallback` (the static sheet, or an empty frame) shows until the plan is
 * ready and stays whenever it cannot be: no site model, the building not
 * tagged in it, only its shell drawn (no units to colour), no WebGL, or the
 * model failing to load.
 */
export default function BuildingPlan2D({
  property,
  buildingLabel,
  fallback = null,
  height = 'h-[420px] sm:h-[480px]',
}) {
  const navigate = useNavigate()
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

  const modelUrl = siteModel?.url ?? null
  const usable = Boolean(modelUrl) && unitCount > 0 && !/^https?:\/\/(localhost|127\.0\.0\.1)/.test(modelUrl)
  const viewer = useViewerState(modelUrl)
  const { Viewer, activate, activated, failure } = viewer

  useEffect(() => {
    if (near && usable && !activated && !failure) activate()
  }, [near, usable, activated, failure, activate])

  const onSelect = (index) => {
    const e = entries.find((x) => x.index === index)
    if (e?.kind === 'unit' && e.unit && e.building) navigate(unitPath(property.slug, e.building.building, e.unit.label))
  }

  const orientation = Number.isFinite(siteModel?.orientation) ? siteModel.orientation : null

  return (
    <div ref={ref} className="relative flex min-w-0 flex-1 flex-col">
      {usable && activated && !failure ? (
        <ErrorBoundary key={viewer.attempt} onError={(error) => viewer.fail(error, 'chunk')}>
          <Suspense fallback={fallback}>
            <Viewer
              url={modelUrl}
              siteEntries={entries}
              selection={indexes}
              homeIndexes={indexes}
              focusMeshes={meshes}
              isolateFocus
              onSelect={onSelect}
              labelKinds={['unit']}
              fixedZoom
              groundless
              orientation={orientation}
              onError={viewer.fail}
              poster={siteModel?.poster}
              fileSize={siteModel?.fileSize}
              defaultMode="2d"
              height={height}
            />
          </Suspense>
        </ErrorBoundary>
      ) : (
        fallback
      )}
    </div>
  )
}
