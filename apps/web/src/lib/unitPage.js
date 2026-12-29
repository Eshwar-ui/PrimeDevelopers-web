// What the unit page (/properties/:slug/units/:building/:unit) says about one
// unit, gathered from the three places the record keeps it: the unit's own
// row, its building, and the property's rate sheet.
//
// Every function here follows one rule: a fact that is missing, or that cannot
// be tied to this unit with certainty, is left out. Nothing is guessed, and a
// figure that belongs to something else — a whole project, a neighbouring unit
// — is never printed against this one.
//
// Free of React, so node --test can load it as it stands.
import { buildingIndexes } from './buildingPlan.js'
import { buildingKey } from './propertyInfo.js'
import { countBuilding } from './unitTotals.js'
import { hasSiteModel, reconcileSite, resolveFacingRoad, toViewerEntries } from './siteModel.js'
import {
  formatArea,
  formatClearHeight,
  formatLeasePrice,
  formatTotalPrice,
  formatUnitLabel,
  getBuildings,
  parsePrice,
  rankNearbyAvailable,
  unitLabelParts,
} from './units.js'
import { unitExtraTags, unitTag } from './unitStatus.js'

const text = (value) => String(value ?? '').trim()
const norm = (value) => text(value).toLowerCase()
const present = (rows) => rows.filter(([, value]) => value)

/** Still on offer: the statuses the public API sends an asking price for. */
export const isOnOffer = (unit) => ['', 'available', 'coming-soon'].includes(text(unit?.status))

/** "Unit" or "Units": a combined suite is written "201+202", or "707 to 714" for a run of them. */
export const unitNoun = (label) => (unitLabelParts(label).length > 1 || /\d\s*(?:to|-|–)\s*\d/i.test(text(label)) ? 'Units' : 'Unit')

/** "Unit 700", "Units 201 + 202", "Units 707 to 714". */
export const unitTitle = (label) => `${unitNoun(label)} ${formatUnitLabel(label)}`.trim()

/* ── the rate sheet ─────────────────────────────────────────────────── */

// A sheet row names its units by hand — "603", "604, 606", "Unit 905".
const rowUnits = (row) =>
  text(row?.unit)
    .split(/[,&/]/)
    .flatMap(unitLabelParts)
    .map((part) => norm(part.replace(/^units?\s+/i, '')))
    .filter(Boolean)

const digits = (value) => text(value).match(/\d+/)?.[0]?.replace(/^0+(?=\d)/, '') ?? null

// Unit numbers repeat between buildings, and a sheet with no building column
// cannot say which "101" it means.
const isAmbiguous = (property, building, parts) =>
  getBuildings(property).some(
    (b) => b.building !== building?.building && (b.unitList ?? []).some((u) => unitLabelParts(u.label).some((p) => parts.includes(norm(p)))),
  )

function sheetRow(table, property, building, unit) {
  const parts = unitLabelParts(unit?.label).map(norm)
  if (!parts.length) return null
  return (
    (table?.rows ?? []).find((row) => {
      const named = rowUnits(row)
      if (!parts.every((part) => named.includes(part))) return false
      return text(row.building) ? digits(row.building) === digits(building?.building) : !isAmbiguous(property, building, parts)
    }) ?? null
  )
}

/**
 * This unit's line on the property's price list (`detail.pricing.units`), or
 * null. Each row prices one unit and lists every unit that shares the price.
 *
 * Only for a unit still on offer — the sheet is typed by hand and outlives a
 * sale — and only while the sizes agree. A combined suite therefore needs a
 * size on both sides: "201, 202" on the sheet is the price of either, not of
 * the two knocked together.
 */
export function unitSheetRow(property, building, unit) {
  if (!isOnOffer(unit)) return null
  const row = sheetRow(property?.detail?.pricing?.units, property, building, unit)
  if (!row) return null
  const onSheet = formatArea(row.size)
  const onUnit = formatArea(unit.size)
  if (onSheet && onUnit) return onSheet === onUnit ? row : null
  return unitLabelParts(unit.label).length > 1 ? null : row
}

/**
 * This unit as an investment: a let unit for sale with its tenant in place
 * (`detail.pricing.capRate`). One row can sell several units at one price, so
 * `soldWith` names the others. The tenant is named under the same switch the
 * property page's table uses; otherwise only their trade is given.
 */
export function unitInvestment(property, building, unit) {
  if (!['leased', 'for-sale-with-tenant'].includes(text(unit?.status))) return null
  const table = property?.detail?.pricing?.capRate
  const row = sheetRow(table, property, building, unit)
  if (!row) return null
  const own = new Set(unitLabelParts(unit.label).map(norm))
  const facts = present([
    ['Price', text(row.price)],
    ['Cap rate', text(row.capRate)],
    ['Lease term', text(row.leaseTerm)],
    ['Yearly rent', text(row.rent)],
    ['Yearly NNN', text(row.nnn)],
    ['Tenant', table.showTenantNames === true ? text(row.tenant) || text(row.businessType) : text(row.businessType)],
  ])
  if (!facts.length) return null
  return { facts, soldWith: rowUnits(row).filter((part) => !own.has(part)), size: formatArea(row.size) }
}

/* ── the facts ──────────────────────────────────────────────────────── */

// "$27" → "$27 / SF". A cell that is words ("Lease only") stays as written.
const rate = (value, per) => {
  const typed = text(value)
  if (!typed) return null
  return /^\$?[\d.,]+$/.test(typed) ? `${typed.startsWith('$') ? '' : '$'}${typed} / ${per}` : typed
}

/**
 * What the unit costs. The unit's own price wins over the sheet's, and the
 * sheet's extras (NNN, price per SF) appear only beside the price they were
 * worked out from.
 *
 * The older free-text `rate` is labelled plainly "Price": it holds a yearly
 * rate on some units and a sale total on others (POW Lewisville Phase II's
 * "$995,625"), and nothing on the record says which.
 */
export function unitPricing(property, building, unit) {
  const sheet = unitSheetRow(property, building, unit)
  const own = { lease: parsePrice(unit?.leasePrice), sale: parsePrice(unit?.salePrice) }
  const sheetLease = sheet && (own.lease === null || own.lease === parsePrice(sheet.lease))
  const sheetSale = sheet && (own.sale === null || own.sale === parsePrice(sheet.salePrice))

  const sale = formatTotalPrice(unit?.salePrice) ?? ((sheetSale && text(sheet.salePrice)) || null)
  const lease = formatLeasePrice(unit?.leasePrice) ?? (sheetLease ? rate(sheet.lease, 'SF / yr') : null)
  const typed = text(unit?.rate)
  const repeats = typed && [sale, lease].some((shown) => shown && parsePrice(shown) === parsePrice(typed))

  const rows = present([
    ['Sale price', sale],
    ['Sale price per SF', sheetSale ? rate(sheet.salePsf, 'SF') : null],
    ['Lease price', lease],
    ['NNN', sheetLease ? rate(sheet.nnn, 'SF / yr') : null],
    ['Yearly rent with NNN', sheetLease ? text(sheet.annualRent) : null],
    ['Sold price', formatTotalPrice(unit?.soldPrice)],
    ['Price', repeats ? null : typed],
  ])
  return rows.length || !isOnOffer(unit) ? rows : [['Price', 'On request']]
}

/**
 * A building's own floor area, or null when the figure is not its own. Centro
 * Plaza's ten buildings each carry the size of the whole project, which would
 * put every unit there in a 150,638 sq ft building.
 */
export function buildingArea(property, building) {
  const area = formatArea(building?.area)
  if (!area) return null
  return getBuildings(property).filter((b) => formatArea(b.area) === area).length > 1 ? null : area
}

const availability = (building) => {
  // Suites, as every other count on the site: "606+608" is two.
  const free = countBuilding(building).available
  return free ? `${free} ${free === 1 ? 'unit' : 'units'} available` : 'None available'
}

/** The size on the unit, or the one the sheet gives for this unit alone. */
export function unitArea(property, building, unit) {
  const own = formatArea(unit?.size)
  if (own) return own
  const sheet = unitSheetRow(property, building, unit)
  if (sheet) return formatArea(sheet.size)
  const investment = unitInvestment(property, building, unit)
  return investment && !investment.soldWith.length ? investment.size : null
}

/** The overview's fact groups, each `{ title, rows: [[term, value]] }`; empty groups are dropped. */
export function unitFactGroups(property, building, unit) {
  const parts = unitLabelParts(unit?.label)
  const frontage = text(unit?.frontage)
  const mezzanine = formatArea(unitSheetRow(property, building, unit)?.mezzanine)
  return [
    {
      title: 'The space',
      rows: present([
        [parts.length > 1 ? 'Units combined' : 'Unit', formatUnitLabel(unit?.label)],
        ['Status', unitTag(unit).label],
        ['Type', unitExtraTags(unit).join(', ')],
        ['Size', unitArea(property, building, unit)],
        ['Clear height', formatClearHeight(unit?.clearHeight)],
        ['Frontage', /^[\d.,\s]+$/.test(frontage) ? `${frontage} ft` : frontage],
        ['Fronts', resolveFacingRoad(building, unit)],
        ['Mezzanine', mezzanine && `Up to ${mezzanine}`],
      ]),
    },
    { title: 'Pricing', rows: unitPricing(property, building, unit) },
    {
      title: 'The building',
      rows: present([
        ['Building', text(building?.building)],
        ['Building size', buildingArea(property, building)],
        ['In this building', availability(building)],
        ['Parking', text(building?.parking)],
        ['Property type', text(property?.category)],
      ]),
    },
  ].filter((group) => group.rows.length)
}

/** The hero's figures: size, what it costs (or returns), and what else is free beside it. */
export function unitHeadline(property, building, unit) {
  const prices = unitPricing(property, building, unit).filter(([term]) => ['Sale price', 'Lease price', 'Sold price', 'Price'].includes(term))
  const investment = unitInvestment(property, building, unit)
  const returns = (investment?.facts ?? [])
    .filter(([term]) => ['Price', 'Cap rate'].includes(term))
    // A price that also buys the unit next door says so beside the figure.
    .map(([term, value]) => [term === 'Price' && investment.soldWith.length ? `Price with ${investment.soldWith.join(', ')}` : term, value])
  return present([
    ['Size', unitArea(property, building, unit)],
    ...(returns.length ? returns : prices.slice(0, 2)),
    [text(building?.building) || 'Building', availability(building)],
  ])
}

/* ── around the unit ────────────────────────────────────────────────── */

/**
 * Which drawing can show where the unit is:
 *   'unit'  — the site model draws this unit, so the 2D plan can outline it;
 *   'units' — it draws the building's units, but not this one;
 *   'sheet' — no such model, but the building has a plan image;
 *   null    — neither. A model that has only the building's shell counts as
 *             neither: one grey block says nothing about where a unit is.
 */
export function unitPlanKind(property, building, unit) {
  if (hasSiteModel(property)) {
    const siteModel = property.detail.siteModel
    const entries = toViewerEntries(reconcileSite(siteModel.meshNames ?? [], getBuildings(property), siteModel))
    if (buildingIndexes(entries, building?.building).unitCount > 0) {
      // Asked of the unit directly. planSelection() answers an undrawn unit with
      // its whole building, which in a building with one drawn unit is that unit.
      const drawn = entries.some(
        (e) => e.kind === 'unit' && buildingKey(e.building?.building) === buildingKey(building?.building) && norm(e.unit?.label) === norm(unit?.label),
      )
      return drawn ? 'unit' : 'units'
    }
  }
  return building?.planImage ? 'sheet' : null
}

/** Free units to look at next, this building's first — `rankNearbyAvailable` without the unit itself. */
export const otherAvailable = (property, building, unit) =>
  rankNearbyAvailable(getBuildings(property), building).filter(
    (item) => !(item.buildingLabel === building?.building && norm(item.unit.label) === norm(unit?.label)),
  )
