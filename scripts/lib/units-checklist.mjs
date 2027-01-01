// The client's units checklist (Google Sheet, read 28 Dec 2026) laid over a
// property record: status, how it is offered, business, logo, type and tags.
// `units-checklist.json` holds only what the public site shows. The sheet names
// private buyers too; those are never put in this repo.
import { readFileSync } from 'node:fs'
import { TRACKED_FIELDS, isTrackerUnit, sameTrackedValue, trackerValues } from '../../apps/web/src/admin/unitChecks.js'
import { unitLabelParts } from '../../apps/web/src/lib/units.js'
import { withCountedTotals } from '../../apps/web/src/lib/unitTotals.js'

export const CHECKLIST = JSON.parse(readFileSync(new URL('./units-checklist.json', import.meta.url), 'utf8'))

/** Pale artwork, shown on a dark panel. */
export const PALE_LOGOS = new Set(['spot-fusion-kitchen', 'luxyn', 'house-of-chettinad', 'mango-mango-stacked-white', 'reagan-100_maha-beauty-studio'])

// Which of a shared row's photographs, in order, belongs to which business: read
// off the shop signs. A unit left out has no photograph of its own.
const PHOTOS = {
  'centro-plaza': {
    101: [0], 102: [1], 103: [2], '104+105+106': [3, 4],
    '201+202': [0, 1], '203+204': [2, 3],
    301: [0], 302: [1], 303: [2],
    402: [0], 404: [1],
  },
  'reagan-crossing': { 200: [], 202: [0], 204: [0], 214: [1], 600: [0] },
}

// Shapes whose names say only which row they were in, placed by where they stand
// along the building in the 3D file.
const SHAPES = {
  'centro-plaza': {
    'B2-201_202-23': '201+202', 'B2-201_202-25': '201+202', 'B2-203_204-21': '203+204', 'B2-203_204-22': '203+204',
    'B3-301_302_303-39': '301', 'B3-301_302_303-37': '302', 'B3-301_302_303-35': '303',
  },
  'reagan-crossing': { 'B2-200_202-1': '200', 'B2-200_202-2': '202', 'B2-204_214-1': '204', 'B2-204_214-2': '214', 'B6-601': '600' },
}

const PUBLIC_TENANT = new Set(['available', 'leased', 'for-sale-with-tenant'])

/** One unit with the sheet's row on it. `logos` maps a logo's file name to its URL. */
function withRow(unit, row, logos) {
  const next = {
    ...unit,
    label: row.label,
    status: row.status,
    offer: row.offer ?? '',
    use: row.use ?? '',
    tags: row.tags ?? [],
    logo: row.logo ? logos[row.logo] : '',
    logoDark: PALE_LOGOS.has(row.logo),
  }
  if (row.logo && !next.logo) throw new Error(`no picture for the logo ${row.logo}`)
  if (row.size) next.size = row.size
  if (row.business) {
    next.tenant = row.business
    next.publishTenant = true
  } else {
    // A stored name may be the buyer's. It stays only where it stays private.
    delete next.publishTenant
    if (PUBLIC_TENANT.has(row.status)) next.tenant = ''
  }
  return next
}

/** Prime Tracker may disagree with the sheet, and its hourly push must not win. */
function keptFromTracker(unit, isSplit) {
  if (!isTrackerUnit(unit)) return unit
  const values = isSplit ? null : trackerValues(unit)
  const own = ['status', 'size', 'tenant'].filter((f) => (values ? f in values && !sameTrackedValue(f, unit[f], values[f]) : f !== 'size' || unit.size))
  const kept = (unit.trackerOverrides ?? []).filter((f) => TRACKED_FIELDS.includes(f) && !['status', 'size', 'tenant'].includes(f))
  return { ...unit, trackerSync: true, trackerOverrides: [...new Set([...kept, ...own])] }
}

/** Only the business and its logo from the sheet's row, for the units in `labels`; everything else on the unit stays. */
export function applyBusinesses(property, labels, logos) {
  const changes = []
  const buildings = property.detail.floorPlans.buildings.map((building) => {
    const rows = CHECKLIST[property.slug]?.[building.building] ?? []
    const unitList = building.unitList.map((unit) => {
      const row = labels.includes(unit.label) && rows.find((r) => r.label === unit.label)
      if (!row) return unit
      const logo = logos[row.logo]
      if (!logo) throw new Error(`no picture for the logo ${row.logo}`)
      const logoDark = PALE_LOGOS.has(row.logo)
      if (unit.tenant === row.business && unit.logo === logo && (unit.logoDark === true) === logoDark) return unit
      changes.push([`unit ${unit.label} business`, `${unit.tenant || '(none)'}, ${unit.logo ? 'with' : 'no'} logo`, `${row.business}, logo ${row.logo}`])
      return keptFromTracker({ ...unit, tenant: row.business, publishTenant: true, logo, logoDark }, unit.trackerSplit === true)
    })
    return { ...building, unitList }
  })
  return { next: { ...property, detail: { ...property.detail, floorPlans: { ...property.detail.floorPlans, buildings } } }, changes }
}

export function applyChecklist(property, logos) {
  const { slug } = property
  const sheet = CHECKLIST[slug]
  const unmatched = []
  const split = new Map()
  const buildings = property.detail.floorPlans.buildings.map((building) => {
    const rows = sheet[building.building] ?? []
    const used = new Set()
    const unitList = building.unitList.flatMap((unit) => {
      const single = rows.find((r) => r.label === unit.label)
      if (single) {
        used.add(single)
        return [keptFromTracker(withRow(unit, single, logos), unit.trackerSplit === true)]
      }
      const parts = rows.filter((r) => r.from === unit.label)
      if (!parts.length) {
        unmatched.push(`${building.building} ${unit.label}`)
        return [unit]
      }
      const labels = unitLabelParts(unit.label)
      return parts.map((row, i) => {
        used.add(row)
        for (const part of unitLabelParts(row.label)) split.set(`${building.building}::${part}`, row.label)
        const { tracker: _tracker, trackerUnitIds, ...rest } = unit
        const photos = PHOTOS[slug][row.label].map((n) => unit.images?.[n]).filter(Boolean)
        const ids = trackerUnitIds?.length === labels.length ? unitLabelParts(row.label).map((l) => trackerUnitIds[labels.indexOf(l)]) : trackerUnitIds
        const own = { ...rest, images: photos, ...(ids ? { trackerUnitIds: ids, trackerSplit: true } : {}), ...(i ? { x: null, y: null } : {}) }
        return keptFromTracker(withRow(own, row, logos), true)
      })
    })
    for (const row of rows) if (!used.has(row)) unmatched.push(`${building.building} ${row.label} (sheet only)`)
    return { ...building, unitList }
  })

  const detail = { ...property.detail, floorPlans: { ...property.detail.floorPlans, buildings } }
  const bindings = property.detail.siteModel?.unitBindings
  if (bindings && split.size) {
    const unitBindings = Object.fromEntries(
      Object.entries(bindings).map(([mesh, bound]) => {
        const label = SHAPES[slug]?.[mesh] ?? split.get(`${bound.buildingLabel}::${mesh.replace(/^B\d+-/, '')}`)
        return [mesh, label ? { ...bound, unitLabel: label } : bound]
      }),
    )
    detail.siteModel = { ...property.detail.siteModel, unitBindings }
  }
  return { next: withCountedTotals({ ...property, detail }), unmatched }
}
