// The Availability band of the info page (/properties/:slug/info), as data:
// every unit or lot on the property's live record, grouped by building, with
// the totals and the filter counts over it.
//
// Nothing here is typed into the info content, so the band moves with every
// sale and letting. Totals come from countBuilding() and never from adding up
// the rows on screen: a combined suite is one row and two units, and a tenant
// with a whole building is one row and twenty. That is what keeps this page
// and the property page on one answer.
//
// Free of React, so node --test can load it as it stands.
import { countBuilding, countBuildings } from './unitTotals.js'
import { unitArea, unitPricing } from './unitPage.js'
import { formatUnitLabel, getBuildings, getUnits, labelSlug, unitLabelParts, unitPath } from './units.js'
import { UNIT_STATUSES, isCapUnit, unitTag } from './unitStatus.js'

const text = (value) => String(value ?? '').trim()
const statusOf = (row) => row?.status || 'available'

/** The order the statuses are read in: what can be taken, then what is gone, then what is on its way. */
const STATUS_ORDER = ['available', 'for-sale-with-tenant', 'under-contract', 'leased', 'sold', 'coming-soon']

/**
 * Label and swatch for a status. Unlike unitStatusMeta(), one the site does not
 * know keeps its own name in grey: read as "Available" it would contradict the
 * totals, which do not count it as free.
 */
export const statusMeta = (value) =>
  UNIT_STATUSES.find((s) => s.value === value) ?? {
    value,
    label: text(value).replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase()),
    swatch: 'bg-content/40',
  }

/**
 * How many of a count are in one status, or all of them for none. `available`
 * has its own field because a building with no rows yet keeps a typed figure
 * there that `byStatus` cannot hold.
 */
export const countIn = (count, status = '') =>
  !status ? count.total : status === 'available' ? count.available : (count.byStatus?.[status] ?? 0)

/** The statuses a count holds, each with its number, none of them zero. */
export const statusCounts = (count) =>
  [...STATUS_ORDER, ...Object.keys(count.byStatus ?? {}).filter((s) => !STATUS_ORDER.includes(s))]
    .map((status) => ({ ...statusMeta(status), count: countIn(count, status) }))
    .filter((s) => s.count > 0)

/* ── units ──────────────────────────────────────────────────────────── */

// The figures the unit page's hero prints, under the same names. Its extras
// (NNN, price per SF) stay on that page.
const PRICE_TERMS = new Set(['Sale price', 'Lease price', 'Sold price', 'Price'])
const ON_REQUEST = 'On request'

function unitRow(property, building, unit) {
  const linked = property.slug && labelSlug(building.building) && labelSlug(unit.label)
  return {
    key: unit.index,
    label: formatUnitLabel(unit.label),
    count: Math.max(1, unitLabelParts(unit.label).length),
    status: statusOf(unit),
    tag: unitTag(unit).label,
    cap: isCapUnit(unit),
    logo: text(unit.logo) || null,
    logoDark: unit.logoDark === true,
    size: unitArea(property, building, unit),
    tenant: text(unit.tenant) || null,
    prices: unitPricing(property, building, unit).filter(([term]) => PRICE_TERMS.has(term)),
    href: linked ? unitPath(property.slug, building.building, unit.label) : null,
  }
}

function unitGroup(property, building, index) {
  const count = countBuilding(building)
  const rows = getUnits(building).map((unit) => unitRow(property, building, unit))
  // One row for the whole building is that many units, not the parts of its label.
  if (rows.length === 1) rows[0].count = count.total
  return {
    key: `b${index}`,
    label: text(building.building) || `Building ${index + 1}`,
    count,
    rows,
    // Units the building is known to have and nobody has listed yet.
    unlisted: Math.max(0, count.total - rows.reduce((sum, row) => sum + row.count, 0)),
  }
}

/* ── lots ───────────────────────────────────────────────────────────── */

const usd = (n) => `$${n.toLocaleString('en-US')}`

/** A lot's figures, formatted as the property page's own lot cards are (PropertyLots.jsx). */
const LOT_FIELDS = [
  ['acres', 'Acres', (n) => n.toFixed(2)],
  ['landSf', 'SF', (n) => n.toLocaleString('en-US')],
  ['pricePerSf', 'Price per SF', usd],
  ['price', 'Price', usd],
]
const ALWAYS = new Set(['acres', 'landSf'])

const lotRow = (row, index) => ({
  key: index,
  label: text(row.lot),
  count: 1,
  status: statusOf(row),
  figures: Object.fromEntries(LOT_FIELDS.map(([key, , format]) => [key, Number.isFinite(row[key]) ? format(row[key]) : null])),
})

function countLots(rows) {
  const byStatus = {}
  for (const row of rows) byStatus[row.status] = (byStatus[row.status] ?? 0) + 1
  return { total: rows.length, available: byStatus.available ?? 0, byStatus }
}

/* ── the band ───────────────────────────────────────────────────────── */

/**
 * Everything the band shows, or null for a property with no units and no lots.
 *
 * `{ kind, count, groups, has }`: `groups` are the buildings in the record's
 * order, or the one group of lots. `has` says which optional columns any row
 * fills; one that none does is left off rather than drawn as a column of dashes.
 */
export function propertyAvailability(property) {
  const buildings = getBuildings(property)
  if (buildings.some((b) => b?.unitList?.length)) {
    // In number order, as in the plan's own menu; records keep the order they were
    // typed in, which starts Reagan Crossing at Building 6.
    const groups = buildings
      .map((b, i) => unitGroup(property, b ?? {}, i))
      .filter((g) => g.count.total > 0)
      .sort((a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true }))
    const rows = groups.flatMap((g) => g.rows)
    return {
      kind: 'units',
      count: countBuildings(buildings),
      groups,
      has: {
        tenant: rows.some((row) => row.tenant),
        price: rows.some((row) => row.prices.some(([, value]) => value !== ON_REQUEST)),
      },
    }
  }

  const rows = (property?.detail?.lots?.rows ?? []).filter((row) => row?.lot).map(lotRow)
  if (!rows.length) return null
  const count = countLots(rows)
  const figures = LOT_FIELDS.filter(([key]) => ALWAYS.has(key) || rows.some((row) => row.figures[key]))
  return {
    kind: 'lots',
    count,
    groups: [{ key: 'lots', label: 'Lots', count, rows, unlisted: 0 }],
    has: { figures: figures.map(([key, label]) => ({ key, label })) },
  }
}

export const NO_FILTERS = Object.freeze({ status: '', group: '' })

/**
 * The groups that pass the filters, each with only its matching rows, and how
 * many units that is. A building whose units are counted but not listed stays
 * for as long as it holds the status asked for.
 */
export function filterAvailability(data, { status = '', group = '' } = NO_FILTERS) {
  const groups = data.groups
    .filter((g) => (!group || g.key === group) && countIn(g.count, status) > 0)
    .map((g) => ({ ...g, rows: status ? g.rows.filter((row) => row.status === status) : g.rows }))
  return { groups, shown: groups.reduce((sum, g) => sum + countIn(g.count, status), 0) }
}

/**
 * The number beside each filter option: what choosing it would show with the
 * other filter as it is, so picking "Sold" does not turn every other status to 0.
 */
export function filterOptions(data, { status = '', group = '' } = NO_FILTERS) {
  const inGroup = data.groups.filter((g) => !group || g.key === group)
  const sum = (value) => inGroup.reduce((n, g) => n + countIn(g.count, value), 0)
  return {
    status: statusCounts(data.count).map((s) => ({ value: s.value, label: s.label, count: sum(s.value) })),
    group: data.groups.map((g) => ({ value: g.key, label: g.label, count: countIn(g.count, status) })),
  }
}
