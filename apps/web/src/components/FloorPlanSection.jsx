import { Suspense, useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ErrorBoundary from './ErrorBoundary'
import FloorPlanInteractive from './FloorPlanInteractive'
import UnitComparePanel from './UnitComparePanel'
import UnitDetailCard from './UnitDetailCard'
import { preloadUnitImages } from '../lib/preloadUnitImages'
import UnitList from './UnitList'
import ViewerFallback, { ViewerNotice } from './floorplan/ViewerFallback'
import ViewerLaunch from './floorplan/ViewerLaunch'
import { loadViewer, useViewerState } from './floorplan/useViewerState'
import { UNIT_STATUSES } from '../lib/unitStatus'
import { bearingLabel, countByStatus, findUnitByLabel, getModel, getUnits, unitPath } from '../lib/units'
import { sized } from '../lib/images'

// The viewer is lazy so three/fiber/drei never enter the main bundle: a
// visitor who does not open the 3D view pays nothing for it. useViewerState
// owns the lazy component, so Retry can replace one whose chunk failed.

// One source of truth for the height of the plan column, so the 3D viewer, its
// poster, its skeleton and the detail panel beside it all agree. If these drift
// the two columns stop aligning and the whole layout looks accidental.
//
// lg is deliberately *shorter* than md rather than taller: md is still the
// full-width stacked layout, while lg is the moment the panel takes half of
// the row away. Holding the md height there would leave the model in a tall
// narrow slot, which is the worst shape to orbit a wide site plan in. The
// height climbs again as the column gets its width back.
const PLAN_HEIGHT = 'h-[340px] sm:h-[420px] md:h-[500px] lg:h-[calc(100dvh-7rem)]'

// A height, not a cap: the panel is exactly as tall as the plan beside it.
// Capped, it resized on every unit clicked — the photograph, the figures and
// the enquiry button all jumped — and a long unit scrolled inside a frame whose
// top could already be under the bars. Fixed, it is one steady frame, and the
// card lays itself out to fit it: a fixed photograph band, the figures, and a
// description that fades rather than pushing anything out of view.
const PANEL_HEIGHT = 'lg:h-[calc(100dvh-7rem)]'

// Enough to be useful, few enough that each column stays wide enough to read.
// Past this the table is a horizontal scroll of narrow slivers, which is worse
// than being told to drop one first.
const COMPARE_MAX = 4

const sameSelection = (a, b) => a.length === b.length && a.every((value, i) => value === b[i])

/**
 * Decides which of four tiers a visitor gets and owns the selection shared
 * between them. Tiers degrade presentation only — every one of them reaches
 * complete unit information:
 *
 *   1. 3D viewer      — WebGL available, model uploaded, visitor activates it
 *   2. 2D pin plan    — no WebGL, no model, or the viewer failed
 *   3. Unit list      — no plan image either
 *   4. Server-rendered list — no JavaScript, or a crawler
 *
 * The unit list is always in the DOM, which is what makes tier 4 real rather
 * than aspirational.
 */
export default function FloorPlanSection({
  building,
  propertyId,
  offer = '',
  // A unit's own page: the unit label to open on. The address bar is left alone
  // there, and so is the unit list, which that page has in full underneath.
  home = null,
}) {
  // The route's own slug: this section only ever renders under /properties/:slug.
  const { slug: propertySlug } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  // Unit indexes in the order they were picked. The *last* one is the primary
  // selection — what the detail panel describes and what the camera flies to —
  // so adding a unit to a comparison also shows you the unit you just added
  // rather than leaving the panel on the first one you picked.
  const [selection, setSelection] = useState(() => {
    const start = home ? findUnitByLabel(getUnits(building), home)?.index : null
    return start == null ? [] : [start]
  })
  // Whether a plain tap adds to the selection or replaces it. A mode rather
  // than modifier-only, because a modifier key does not exist on the phones
  // and tablets brokers actually show sites on. Modifier-click still works and
  // needs no mode, for anyone on a desktop who already expects it.
  const [compareMode, setCompareMode] = useState(false)
  const [statusFilter, setStatusFilter] = useState(null)
  // Unit index -> compass bearing, measured off the geometry once the model is
  // in. Absent until then, and absent entirely when the admin has not set an
  // orientation — aspect is a claim about the real world, so it is only made
  // when someone has said which way the model actually points.
  const [facings, setFacings] = useState(null)

  const units = useMemo(() => getUnits(building), [building])

  // Each unit's card photograph, warmed in the background, so a tap shows the
  // unit's own picture at once rather than the previous unit's.
  useEffect(() => preloadUnitImages(units), [units])
  const model = getModel(building)
  const bindings = useMemo(() => model?.bindings ?? {}, [model])
  const counts = useMemo(() => countByStatus(units), [units])

  // Never try to load a localhost URL from a deployed origin — it will always
  // fail with a CORS/ERR_FAILED error and can crash the WebGL context.
  const modelUrl = model?.url ?? null
  const isLocalhostUrl = modelUrl ? /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?/.test(modelUrl) : false
  const viewer = useViewerState(modelUrl)
  // Which view the visitor asked for on the launch poster. The viewer mounts
  // in it and the 2D/3D toggle inside still switches.
  const [launchMode, setLaunchMode] = useState('3d')
  const launch = (mode) => () => {
    setLaunchMode(mode)
    viewer.activate()
  }
  const { Viewer } = viewer
  const canShow3D = Boolean(modelUrl) && !isLocalhostUrl && !viewer.failure
  const poster = model?.poster || building?.planImage || null

  // Deep link in. An unknown unit is not an error — the viewer simply opens in
  // its default state, which is what a stale shared link should do. `unit` is
  // the original single-unit parameter and is still read, so links shared
  // before comparison existed keep working.
  //
  // The equality guard is load-bearing: `select` below writes these same
  // parameters, so without it every write would feed back in here as a fresh
  // array and re-render on a loop.
  useEffect(() => {
    if (home) return
    const raw = searchParams.get('units') ?? searchParams.get('unit')
    if (!raw) return
    const next = raw
      .split(',')
      .map((label) => findUnitByLabel(units, label)?.index)
      .filter((index) => index != null)
      .slice(0, COMPARE_MAX)
    setSelection((current) => (sameSelection(current, next) ? current : next))
  }, [searchParams, units, home])

  // Deep link out, so a broker can send a colleague straight to one unit — or
  // to the exact comparison they were just looking at.
  const applySelection = useCallback(
    (next) => {
      setSelection(next)
      if (home) return
      const labels = next.map((index) => units.find((unit) => unit.index === index)?.label).filter(Boolean)
      const params = new URLSearchParams(searchParams)
      params.delete('unit')
      params.delete('units')
      // One unit keeps writing the singular parameter, so the common case
      // still produces the short link people were already sharing.
      if (labels.length === 1) params.set('unit', labels[0])
      else if (labels.length > 1) params.set('units', labels.join(','))
      setSearchParams(params, { replace: true })
    },
    [units, searchParams, setSearchParams, home],
  )

  const select = useCallback(
    (index, additive = false) => {
      if (!(additive || compareMode)) {
        applySelection([index])
        return
      }
      // Additive taps toggle, so the same gesture that adds a unit to the
      // comparison takes it back out — there is no separate "deselect".
      if (selection.includes(index)) {
        applySelection(selection.filter((value) => value !== index))
        return
      }
      if (selection.length >= COMPARE_MAX) return
      applySelection([...selection, index])
    },
    [selection, compareMode, applySelection],
  )

  const clearSelection = useCallback(() => applySelection([]), [applySelection])

  // No observer mounting the viewer as it scrolls into reach any more: the
  // model waits for the visitor to press "View 3D model". See ViewerLaunch.

  // The most recent pick, not the first: see the note on `selection`.
  const primaryIndex = selection.length ? selection[selection.length - 1] : null
  const selectedUnit = units.find((unit) => unit.index === primaryIndex) ?? null
  // Kept in selection order rather than list order, so the columns of the
  // comparison sit in the order the visitor built them.
  const comparedUnits = useMemo(
    () => selection.map((index) => units.find((unit) => unit.index === index)).filter(Boolean),
    [selection, units],
  )

  // Only published when the admin has set an orientation — without one the
  // bearings are measured against an arbitrary axis and would name a direction
  // nobody has verified. A broker repeats these to a client.
  const hasOrientation = Number.isFinite(model?.orientation)
  const aspectOf = (index) =>
    hasOrientation && facings && index != null ? bearingLabel(facings.get(index)) : null

  // Status travels with the enquiry so sales can tell a genuine enquiry from
  // one made against data that has since changed. `property` carries the
  // property's row id — the API requires propertyId and unitLabel together to
  // attribute a lead to a unit, and rejects a half-specified pair. Without it
  // the contact page has no way to attribute the enquiry to a unit at all.
  const enquire = (unit) =>
    navigate(
      `/contact?${new URLSearchParams({
        unit: unit.label ?? '',
        building: building?.building ?? '',
        status: unit.status ?? '',
        property: propertyId ?? '',
        // Carried explicitly: this is a client-side route change, so
        // document.referrer stays empty and the contact page has no other way
        // to know which property page the enquiry came from.
        from: `${window.location.pathname}?unit=${encodeURIComponent(unit.label ?? '')}`,
      })}`,
    )

  if (!units.length && !building?.planImage && !model?.url) return null

  return (
    <div className="flex flex-col gap-4">
      {/* Plan and detail sit side by side from lg up. Clicking a unit and then
          having to look away from the model to read what you clicked is the
          single worst moment in the old stacked layout — on a tall viewer the
          answer was below the fold entirely. Two columns keep the question and
          the answer in one glance. Below lg there is no room for that, so the
          panel falls back underneath, which is where it always was. */}
      {/* 2.2fr, not 3fr. The plan is still the larger half by a wide margin,
          but at a 3:1 split the detail column came out at 366px on a 1680px
          screen — narrow enough that the specs sat below the fold and the
          unit's figures, which are the whole reason to click a unit, were
          the part you had to scroll for. */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2.2fr)_minmax(21rem,1fr)] lg:items-start">
        <div className="relative min-w-0">
          {/* Over the model, which leaves its corners empty. A plan sheet is
              drawn right to its edges, so there the filters sit above it
              rather than on top of units. */}
          <div
            className={
              canShow3D
                ? 'absolute right-4 top-4 z-20 flex max-w-[calc(100%-6.5rem)] flex-nowrap justify-end gap-2 overflow-x-auto sm:right-5 sm:top-5'
                : 'mb-3 flex flex-wrap gap-2'
            }
          >
            {UNIT_STATUSES.map((status) => {
              const count = counts[status.value] ?? 0
              const isActive = statusFilter === status.value
              return (
                <button
                  key={status.value}
                  type="button"
                  disabled={!count}
                  aria-pressed={isActive}
                  onClick={() => setStatusFilter(isActive ? null : status.value)}
                  className={`flex min-h-10 shrink-0 items-center gap-2 rounded-full border px-3.5 py-1.5 transition-colors duration-200 disabled:opacity-25 ${
                    isActive ? 'border-white/35 bg-white/16 shadow-[0_12px_28px_-20px_rgba(0,0,0,.9)] backdrop-blur-xl' : 'border-white/12 bg-black/48 shadow-[0_12px_28px_-20px_rgba(0,0,0,.9)] backdrop-blur-xl hover:border-white/28 hover:bg-black/62'
                  }`}
                >
                  <span aria-hidden className={`size-2.5 rounded-sm ${status.swatch}`} />
                  <span className="font-body text-[10px] font-bold uppercase tracking-[0.12em] text-white/65">{status.label}</span>
                  <span className="font-body text-[10px] text-white/40">{count}</span>
                </button>
              )
            })}
            {statusFilter && (
              <button type="button" onClick={() => setStatusFilter(null)} aria-label="Clear status filter" className="grid size-10 shrink-0 place-items-center rounded-full border border-white/12 bg-black/48 text-sm text-white/60 backdrop-blur-xl hover:border-white/28 hover:bg-black/62 hover:text-white">×</button>
            )}
          </div>
          {/* Tier 1 — the interactive model, mounted only once the visitor
              presses for it, so WebGL is never spun up for one who doesn't.
              It opens in 3D rather than the viewer's usual plan view: the
              button said "3D model", and the plan is one tap back. */}
          {canShow3D && viewer.activated && (
            // The boundary catches the viewer's chunk failing to arrive;
            // failures inside the canvas come through onError. Both land on
            // the fallbacks below with a Retry — see useViewerState.
            <ErrorBoundary key={viewer.attempt} onError={(error) => viewer.fail(error, 'chunk')}>
              <Suspense fallback={<ViewerSkeleton poster={poster} />}>
                <Viewer
                  url={modelUrl}
                  units={units}
                  bindings={bindings}
                  selection={selection}
                  onSelect={select}
                  statusFilter={statusFilter}
                  orientation={Number.isFinite(model?.orientation) ? model.orientation : null}
                  onFacings={setFacings}
                  onError={viewer.fail}
                  poster={poster}
                  fileSize={model?.fileSize}
                  defaultMode={launchMode}
                  height={PLAN_HEIGHT}
                />
              </Suspense>
            </ErrorBoundary>
          )}

          {canShow3D && !viewer.activated && (
            <ViewerLaunch poster={poster} height={PLAN_HEIGHT} onLaunch={launch('3d')} onLaunch2D={launch('2d')} onPrefetch={loadViewer} />
          )}

          {/* Tier 2 — the original pin plan, retained rather than replaced. */}
          {!canShow3D && building?.planImage && (
            <>
              <FloorPlanInteractive
                image={building.planImage}
                units={units}
                selection={selection}
                onSelect={select}
                statusFilter={statusFilter}
              />
              {viewer.failure && <ViewerNotice reason={viewer.failure.reason} onRetry={viewer.retry} />}
            </>
          )}

          {/* A model that failed with no plan image to stand in for it: say
              so, rather than leave the column empty, and point at the list. */}
          {viewer.failure && !building?.planImage && (
            <ViewerFallback
              reason={viewer.failure.reason}
              hint="Every unit is listed below."
              poster={poster}
              height={PLAN_HEIGHT}
              onRetry={viewer.retry}
            />
          )}
        </div>

        {/* Sticky because the 2D plan is image-height driven and can run far
            taller than the viewport; the panel then stays with the pins you
            are clicking instead of scrolling off the top. The cap is only
            applied against the fixed-height plan tiers — capping against a
            plan image of unknown height would crop the panel for no reason. */}
        <aside className="lg:sticky lg:top-24">
          <UnitDetailCard
            unit={selectedUnit}
            units={units}
            aspect={aspectOf(primaryIndex)}
            onEnquire={enquire}
            // Jumping between units from the card's foot, so a visitor who
            // lands on a let one can reach a free one without hunting for it
            // back on the plan. Non-additive, like a tap on the plan itself:
            // this replaces what you were looking at rather than building a
            // comparison.
            onSelectUnit={(unit) => select(unit.index)}
            offer={offer}
            height={canShow3D ? PANEL_HEIGHT : ''}
            detailsHref={
              selectedUnit && propertySlug && findUnitByLabel(units, home ?? '')?.index !== selectedUnit.index
                ? unitPath(propertySlug, building?.building, selectedUnit.label)
                : null
            }
          />
        </aside>
      </div>

      {/* Below the plan, not inside the detail column: see the note in
          UnitComparePanel. The plan stays on screen above it, so the model
          keeps showing *where* the units being compared are. */}
      <UnitComparePanel
        units={comparedUnits}
        aspectOf={aspectOf}
        onRemove={(index) => select(index, true)}
        onClear={clearSelection}
        onEnquire={enquire}
      />

      {/* Tier 3 / 4 — always rendered. SEO surface, keyboard path, fallback.
          Collapsed by default once the 3D view is live, since tapping a unit
          on the model is then the intended way in; expanded when it is not,
          because it is the only way in. */}
      {!home && (
        <UnitList
          // Keyed on the tier alone, not on activation, so pressing "View 3D
          // model" does not reset a list the visitor has already opened.
          key={canShow3D ? 'plan' : 'flat'}
          units={units}
          selection={selection}
          onSelect={select}
          statusFilter={statusFilter}
          defaultOpen={!canShow3D}
        />
      )}
    </div>
  )
}

function ViewerSkeleton({ poster }) {
  // surface-alt, not surface: the viewport is a recessed well the plan sits in,
  // and on the light ground a white skeleton is indistinguishable from the
  // section around it — the panel would appear not to exist until the model
  // lands. Matches the ground ModelViewer's own container paints.
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-[var(--color-line)] bg-surface-alt ${PLAN_HEIGHT}`}>
      {poster && <img src={sized(poster, 'card')} alt="" className="h-full w-full object-contain opacity-25" />}
      <div className="absolute inset-0 flex items-center justify-center">
        {/* "3D model", because the viewer now opens in 3D — it only loads
            once someone has pressed a button that says so. */}
        <span className="eyebrow text-content/70">Loading 3D model…</span>
      </div>
    </div>
  )
}
