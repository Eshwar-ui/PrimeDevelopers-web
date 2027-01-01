import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useInView } from 'motion/react'
import { getBuildings, formatArea, formatUnitLabel, hasLargeMark } from '../lib/units'
import { getSiteModel, hasSiteModel, reconcileSite, toViewerEntries } from '../lib/siteModel'
import { buildingKey } from '../lib/propertyInfo'
import { planSelection } from '../lib/buildingPlan'
import { floorName, layoutPlan, labelMode, splitFloors } from '../lib/planGeometry'
import { BUILDING_HEX, planTag, unitStatusMeta } from '../lib/unitStatus'
import { logoGround } from './UnitTags'
import { sized } from '../lib/images'

/**
 * One building of a site model as a fixed 2D plan, for the info page.
 *
 * Drawn as SVG from the model's own shapes (planFootprints.js), not through the
 * 3D viewer: it does not pan, zoom or turn — the whole building is always in
 * frame, turned so its long side runs top to bottom — and each unit's box is
 * big enough to carry what a visitor reads a leasing plan for: the unit number,
 * its size and, where it is let, the tenant's logo or name. Colours and all
 * three come from the property's unit data, which the website admin and the
 * Prime tracker sync write, so a unit sold or leased there shows here on the
 * next page load.
 *
 * A building drawn only as a shell (Centro Plaza's 1, 3, 4 and 7) still gets its
 * outline and name; the unit list beside it carries the rest. A tap on a unit is
 * reported through `onSelectUnit(label)` and `selectedLabel` is outlined. A
 * building with units upstairs (Reagan Crossing's 11 and 12) draws one floor at a
 * time, opening on the selected unit's.
 * `fallback` (the published sheet, or an empty frame) shows only when the plan
 * cannot be drawn: no site model, the building not in it, or the model failing
 * to load.
 */
export default function BuildingPlan2D({
  property,
  buildingLabel,
  selectedLabel = null,
  onSelectUnit,
  fallback = null,
  // Tallest the frame may grow; a long terrace is fitted inside it.
  maxHeight = 640,
}) {
  const ref = useRef(null)
  // Started once the plan is near the screen: the model is a few MB, and a
  // visitor who never scrolls to the buildings should not pay for it.
  const near = useInView(ref, { once: true, margin: '300px 0px' })

  const siteModel = getSiteModel(property)
  const modelUrl = siteModel?.url ?? null
  const buildings = useMemo(() => getBuildings(property), [property])
  const entries = useMemo(() => {
    if (!hasSiteModel(property)) return []
    return toViewerEntries(reconcileSite(siteModel?.meshNames ?? [], buildings, siteModel))
  }, [property, siteModel, buildings])

  // This building's shapes: its units, and any part of it the model tags as the
  // building itself (a shell, or a block with no unit bound to it).
  const own = useMemo(() => {
    const key = buildingKey(buildingLabel)
    return entries.filter(
      (e) => (e.kind === 'unit' || e.kind === 'building') && e.building && buildingKey(e.building.building) === key,
    )
  }, [entries, buildingLabel])

  const usable = Boolean(modelUrl) && own.length > 0
  const [state, setState] = useState({ url: null, footprints: null, failed: false })

  useEffect(() => {
    if (!near || !usable) return undefined
    let live = true
    const names = new Set(own.map((e) => e.meshName))
    import('./floorplan/planFootprints')
      .then(({ loadFootprints }) => loadFootprints(modelUrl, names))
      .then(
        (footprints) => live && setState({ url: modelUrl, footprints, failed: false }),
        () => live && setState({ url: modelUrl, footprints: null, failed: true }),
      )
    return () => {
      live = false
    }
  }, [near, usable, modelUrl, own])

  const floors = useMemo(() => {
    if (!state.footprints) return []
    const shapes = own
      .map((e) => ({ index: e.index, kind: e.kind, ...state.footprints.get(e.meshName) }))
      .filter((s) => s.points?.length)
    return splitFloors(shapes)
  }, [state.footprints, own])

  // The frame's width on screen, so the drawing is fitted to it and each box
  // knows how much it can hold.
  const [frameWidth, setFrameWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const observer = new ResizeObserver(([entry]) => setFrameWidth(entry.contentRect.width))
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const selected = useMemo(() => {
    if (selectedLabel == null) return null
    const hit = planSelection(entries, buildingLabel, selectedLabel)
    return hit.length === 1 ? hit[0] : null
  }, [entries, buildingLabel, selectedLabel])

  // The floor somebody picked, kept only while the same unit is open.
  const place = `${buildingLabel}|${selectedLabel ?? ''}`
  const [picked, setPicked] = useState({ place: null, floor: 0 })
  const selectedFloor = floors.findIndex((shapes) => shapes.some((s) => s.index === selected))
  const floor = Math.min(picked.place === place ? picked.floor : Math.max(selectedFloor, 0), Math.max(floors.length - 1, 0))

  const plan = useMemo(() => {
    const laid = layoutPlan(floors[floor])
    if (!laid) return null
    const byIndex = new Map(own.map((e) => [e.index, e]))
    return { ...laid, shapes: laid.shapes.map((s, i) => ({ ...s, key: i, entry: byIndex.get(s.index) })) }
  }, [floors, floor, own])

  const loading = (
    <div className="relative grid h-[420px] w-full place-items-center rounded-2xl border border-[var(--color-line-inv)] bg-charcoal">
      <div role="status" className="flex w-48 flex-col items-center gap-3 text-center">
        <span className="font-body text-[11px] font-bold uppercase tracking-[0.18em] text-bone-2">Loading floor plan</span>
        <span className="relative h-1 w-full overflow-hidden rounded-full bg-white/10">
          <span className="absolute inset-0 rounded-full bg-accent-soft/70 motion-safe:animate-pulse" />
        </span>
      </div>
    </div>
  )

  const settled = state.url === modelUrl
  let body
  if (!usable || (settled && (state.failed || (state.footprints && !plan)))) body = fallback
  else if (!settled || !plan) body = loading
  else {
    body = (
      <>
        {floors.length > 1 && (
          <div role="group" aria-label={`${buildingLabel} floors`} className="mb-3 flex w-fit gap-1 rounded-full border border-[var(--color-line-inv)] bg-charcoal p-1">
            {floors.map((_, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === floor}
                onClick={() => setPicked({ place, floor: i })}
                className={`min-h-10 rounded-full px-4 font-body text-[13px] font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                  i === floor ? 'bg-bone text-ink' : 'text-bone/75 hover:text-bone'
                }`}
              >
                {floorName(i)}
              </button>
            ))}
          </div>
        )}
        <Plan
          plan={plan}
          frameWidth={frameWidth}
          maxHeight={maxHeight}
          selected={selected}
          onSelectUnit={onSelectUnit}
          buildingLabel={floors.length > 1 ? `${buildingLabel}, ${floorName(floor).toLowerCase()}` : buildingLabel}
        />
      </>
    )
  }

  return (
    <div ref={ref} className="relative flex min-w-0 flex-1 flex-col">
      {body}
    </div>
  )
}

const INSET = 16 // px of frame around the drawing

function Plan({ plan, frameWidth, maxHeight, selected, onSelectUnit, buildingLabel }) {
  // Fitted, never moved: as wide as the frame allows, unless that would make a
  // long building taller than `maxHeight`, in which case the height decides.
  const room = Math.max(frameWidth - INSET * 2, 0)
  const scale = room ? Math.min(room / plan.width, (maxHeight - INSET * 2) / plan.height) : 0
  const width = plan.width * scale
  const height = plan.height * scale
  const units = plan.shapes.filter((s) => s.kind === 'unit').length
  const shell = units === 0
  const points = (s) => s.polygon.map((p) => p.join(',')).join(' ')

  return (
    <div
      className="relative grid w-full place-items-center rounded-2xl border border-[var(--color-line-inv)] bg-charcoal"
      style={{ padding: INSET, minHeight: 320 }}
    >
      <div className="relative" style={{ width, height }}>
        <svg
          viewBox={`0 0 ${plan.width} ${plan.height}`}
          width={width}
          height={height}
          role="img"
          aria-label={`${buildingLabel} floor plan${shell ? '' : `, ${units} units. The list below has each unit's details.`}`}
          className="block"
        >
          {plan.shapes.map((s) => {
            const unit = s.kind === 'unit' ? s.entry?.unit : null
            return (
              <polygon
                key={s.key}
                points={points(s)}
                fill={unit ? unitStatusMeta(unit.status).hex : BUILDING_HEX}
                stroke="#0d1418"
                strokeWidth={1.25}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                className={unit ? 'cursor-pointer transition-[filter] hover:brightness-110' : undefined}
                onClick={unit ? () => onSelectUnit?.(unit.label) : undefined}
              />
            )
          })}
          {/* The selected unit outlined again on top, so its neighbours'
              edges do not half-cover the outline. */}
          {plan.shapes
            .filter((s) => s.index === selected)
            .map((s) => (
              <polygon
                key={`selected-${s.key}`}
                points={points(s)}
                fill="none"
                stroke="#ffffff"
                strokeWidth={3}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            ))}
        </svg>

        {/* Labels as HTML over the drawing: real text at a readable size, laid
            out to whatever each box has room for. */}
        <div aria-hidden className="pointer-events-none absolute inset-0">
          {plan.shapes.map((s) =>
            s.kind === 'unit' && s.entry?.unit ? (
              <UnitLabel key={s.key} shape={s} unit={s.entry.unit} scale={scale} plan={plan} />
            ) : shell ? (
              <BoxLabel key={s.key} shape={s} plan={plan}>
                <span className="rounded-full bg-void/85 px-2 py-0.5 font-body text-[11px] font-bold tracking-[0.08em] text-bone">
                  {s.entry?.building?.building ?? buildingLabel}
                </span>
              </BoxLabel>
            ) : null,
          )}
        </div>
      </div>
    </div>
  )
}

/** A box over a shape's bounds, in percentages of the drawing. */
function BoxLabel({ shape, plan, children, className = '' }) {
  const { x, y, w, h } = shape.box
  return (
    <div
      className={`absolute flex flex-col items-center justify-center overflow-hidden ${className}`}
      style={{
        left: `${(x / plan.width) * 100}%`,
        top: `${(y / plan.height) * 100}%`,
        width: `${(w / plan.width) * 100}%`,
        height: `${(h / plan.height) * 100}%`,
      }}
    >
      {children}
    </div>
  )
}

function UnitLabel({ shape, unit, scale, plan }) {
  const boxHeight = shape.box.h * scale
  const boxWidth = shape.box.w * scale
  const mode = labelMode(boxWidth, boxHeight)
  const area = formatArea(unit.size)
  const tenantName = String(unit.tenant ?? '').trim()
  const logo = String(unit.logo ?? '').trim()

  // The tenant's mark on a white chip (most logos are dark artwork), else its name.
  const tenant = logo ? (
    <img
      src={sized(logo, hasLargeMark(unit) ? 300 : 160)}
      alt=""
      // A short box (a 1,000 sq ft bay is ~45px tall on a laptop) has room for a
      // 14px mark under its number and size; a taller one gets a readable 20px.
      className={`${boxHeight < 56 ? 'h-3.5 py-px' : hasLargeMark(unit) && boxHeight > 110 ? 'h-10 py-1' : 'h-5 py-0.5'} w-auto max-w-[85%] rounded-sm object-contain px-1 ${logoGround(unit)}`}
    />
  ) : tenantName ? (
    <span className="max-w-full truncate font-body text-[10px] font-semibold leading-tight text-[#0d1418]/80">{tenantName}</span>
  ) : null

  // The tag in words where the box has room for a line more; its colour is the box itself.
  const tag = (
    <span className="max-w-full truncate rounded-sm bg-[#0d1418]/85 px-1.5 py-0.5 font-body text-[9px] font-bold leading-none text-white">
      {planTag(unit)}
    </span>
  )

  const number = (
    <span className="font-display text-[13px] font-bold leading-none tabular-nums text-[#0d1418]">
      {formatUnitLabel(unit.label)}
    </span>
  )
  const size = area ? (
    <span className="whitespace-nowrap font-body text-[10px] font-medium leading-none tabular-nums text-[#0d1418]/75">
      {area}
    </span>
  ) : null

  if (mode === 'row') {
    return (
      <BoxLabel shape={shape} plan={plan} className="px-2">
        <span className="flex w-full items-center gap-2">
          {number}
          {boxWidth >= 190 && tag}
          <span className="flex min-w-0 flex-1 justify-center">{tenant}</span>
          {size}
        </span>
      </BoxLabel>
    )
  }
  return (
    <BoxLabel shape={shape} plan={plan} className="gap-0.5 px-1 text-center">
      {mode === 'full' && tenant}
      {number}
      {(mode === 'full' || mode === 'compact') && size}
      {boxWidth >= 56 && boxHeight >= (mode === 'full' && tenant ? 66 : 48) && tag}
    </BoxLabel>
  )
}
