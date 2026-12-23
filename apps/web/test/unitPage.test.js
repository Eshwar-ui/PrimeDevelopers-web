import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildingArea,
  otherAvailable,
  unitArea,
  unitFactGroups,
  unitHeadline,
  unitInvestment,
  unitPlanKind,
  unitPricing,
  unitSheetRow,
  unitTitle,
} from '../src/lib/unitPage.js'

// Shaped like POW Lewisville Phase II: a price list that names several units a
// row, and units that carry the sale total in the old free-text `rate`.
const unit604 = { label: '604', status: 'available', size: '3375', rate: '$995,625' }
const unit703 = { label: '703', status: 'available', size: '3604' }
const phase2 = {
  category: 'Flex',
  detail: {
    floorPlans: {
      buildings: [
        { building: 'Building 6', area: '54,857', parking: 'Yes', unitList: [unit604, { label: '606', status: 'sold' }] },
        { building: 'Building 7', area: '53,860', parking: 'Yes', unitList: [unit703] },
      ],
    },
    pricing: {
      units: {
        rows: [
          { unit: '604, 606', building: '6', size: '3,375', salePrice: '$995,625', salePsf: '$295', lease: '$27', nnn: '$6', annualRent: '$111,375', mezzanine: '1,125' },
          { unit: '703, 704', building: '7', size: '3,604', salePrice: '$1,027,140', salePsf: '$285', lease: '$27', nnn: '$6', annualRent: '$118,932', mezzanine: '' },
        ],
      },
    },
  },
}
const [b6, b7] = phase2.detail.floorPlans.buildings
const rowsOf = (groups, title) => Object.fromEntries(groups.find((g) => g.title === title)?.rows ?? [])

test('a unit is titled by its numbers, and a combined suite in the plural', () => {
  assert.equal(unitTitle('700'), 'Unit 700')
  assert.equal(unitTitle('201+202'), 'Units 201 + 202')
  assert.equal(unitTitle('707 to 714'), 'Units 707 to 714')
  assert.equal(unitTitle(''), 'Unit')
})

test('a unit takes its own line from the price list, with the figures that go with it', () => {
  assert.deepEqual(unitPricing(phase2, b6, unit604), [
    ['Sale price', '$995,625'],
    ['Sale price per SF', '$295 / SF'],
    ['Lease price', '$27 / SF / yr'],
    ['NNN', '$6 / SF / yr'],
    ['Yearly rent with NNN', '$111,375'],
  ])
  assert.equal(rowsOf(unitFactGroups(phase2, b6, unit604), 'The space').Mezzanine, 'Up to 1,125 sq ft')
})

test('the old free-text rate is never called a lease price', () => {
  const noSheet = { detail: { floorPlans: { buildings: [b6] } } }
  assert.deepEqual(unitPricing(noSheet, b6, unit604), [['Price', '$995,625']])
})

test('the price list is not used for a taken unit, another building, or a different size', () => {
  assert.equal(unitSheetRow(phase2, b6, { ...unit604, status: 'sold' }), null)
  assert.equal(unitSheetRow(phase2, b7, { ...unit604 }), null)
  assert.equal(unitSheetRow(phase2, b6, { ...unit604, size: '5000' }), null)
})

test('a combined suite is not given the price of one of its units', () => {
  assert.equal(unitSheetRow(phase2, b6, { label: '604+606', status: 'available', size: '6750' }), null)
  assert.equal(unitSheetRow(phase2, b6, { label: '604+606', status: 'available' }), null)
})

test('a sheet with no building column is not used when two buildings share the number', () => {
  const rows = [{ unit: '101', salePrice: '$1' }]
  const buildings = [
    { building: 'Building 1', unitList: [{ label: '101', status: 'available' }] },
    { building: 'Building 2', unitList: [{ label: '101', status: 'available' }] },
  ]
  const property = { detail: { floorPlans: { buildings }, pricing: { units: { rows } } } }
  assert.equal(unitSheetRow(property, buildings[0], buildings[0].unitList[0]), null)
  const alone = { detail: { floorPlans: { buildings: [buildings[0]] }, pricing: { units: { rows } } } }
  assert.equal(unitSheetRow(alone, buildings[0], buildings[0].unitList[0]), rows[0])
})

test("the unit's own price wins, and the sheet's extras go with the price they came from", () => {
  const own = { ...unit604, rate: '', salePrice: '900000', leasePrice: '30' }
  assert.deepEqual(unitPricing(phase2, b6, own), [
    ['Sale price', '$900,000'],
    ['Lease price', '$30 / SF / yr'],
  ])
})

test('no price reads "On request" while a unit is on offer, and nothing once it is taken', () => {
  const property = { detail: { floorPlans: { buildings: [] } } }
  assert.deepEqual(unitPricing(property, null, { label: '700', status: 'available' }), [['Price', 'On request']])
  assert.deepEqual(unitPricing(property, null, { label: '700', status: 'sold' }), [])
})

test('an investment unit shows its return, names units sold with it, and holds back the tenant', () => {
  const buildings = [{ building: 'Building 5', unitList: [{ label: '513', status: 'leased' }, { label: '516', status: 'leased' }] }]
  const capRate = {
    showTenantNames: false,
    rows: [
      { unit: '516', size: '1,815', price: '$695,750', capRate: '6.50%', tenant: 'A Name', businessType: 'E-commerce retailer' },
      { unit: '513, 515', size: '3,150', price: '$1,526,538', capRate: '6.50%' },
    ],
  }
  const property = { detail: { floorPlans: { buildings }, pricing: { capRate } } }
  const [u513, u516] = buildings[0].unitList
  const single = unitInvestment(property, buildings[0], u516)
  assert.deepEqual(single.soldWith, [])
  assert.equal(Object.fromEntries(single.facts).Tenant, 'E-commerce retailer')
  assert.equal(unitArea(property, buildings[0], u516), '1,815 sq ft')
  assert.deepEqual(unitHeadline(property, buildings[0], u516), [
    ['Size', '1,815 sq ft'],
    ['Price', '$695,750'],
    ['Cap rate', '6.50%'],
    ['Building 5', 'None available'],
  ])
  assert.equal(unitHeadline(property, buildings[0], u513)[0][0], 'Price with 515')
  // The pair's size and price are for both, so neither is this unit's size.
  assert.deepEqual(unitInvestment(property, buildings[0], u513).soldWith, ['515'])
  assert.equal(unitArea(property, buildings[0], u513), null)
  assert.equal(unitInvestment(property, buildings[0], { ...u516, status: 'sold' }), null)
})

test("a building's size is left out when every building carries the project's", () => {
  assert.equal(buildingArea(phase2, b6), '54,857 sq ft')
  const buildings = [{ building: 'Building 1', area: '150638' }, { building: 'Building 2', area: '150638' }]
  assert.equal(buildingArea({ detail: { floorPlans: { buildings } } }, buildings[0]), null)
})

test('a bare unit still has a headline and complete groups, with no empty rows', () => {
  const building = { building: 'Building 7', parking: 'Yes', unitList: [{ label: '700', status: 'available' }, { label: '701+702', status: 'available' }] }
  const property = { category: 'Retail', detail: { floorPlans: { buildings: [building] } } }
  const [unit] = building.unitList
  assert.deepEqual(unitHeadline(property, building, unit), [
    ['Price', 'On request'],
    // "701+702" is two, as in every other count on the site.
    ['Building 7', '3 units available'],
  ])
  const groups = unitFactGroups(property, building, unit)
  assert.deepEqual(groups.map((g) => g.title), ['The space', 'Pricing', 'The building'])
  assert.ok(groups.every((g) => g.rows.every(([, value]) => value)))
})

test('the plan outlines a unit the model draws, and falls back honestly when it does not', () => {
  const buildings = [
    { building: 'Building 1', unitList: [{ label: '101' }, { label: '102' }] },
    { building: 'Building 2', unitList: [{ label: '201' }] },
    { building: 'Building 3', unitList: [{ label: '301' }], planImage: '/plan.webp' },
  ]
  const siteModel = {
    url: '/site.glb',
    meshNames: ['m1', 'm2'],
    unitBindings: { m1: { buildingLabel: 'Building 1', unitLabel: '101' } },
    buildingBindings: { m2: 'Building 2' },
  }
  const property = { detail: { siteModel, floorPlans: { buildings } } }
  assert.equal(unitPlanKind(property, buildings[0], { label: '101' }), 'unit')
  assert.equal(unitPlanKind(property, buildings[0], { label: '102' }), 'units')
  assert.equal(unitPlanKind(property, buildings[1], { label: '201' }), null)
  assert.equal(unitPlanKind(property, buildings[2], { label: '301' }), 'sheet')
})

test('the other available units leave out the one being read', () => {
  const labels = otherAvailable(phase2, b6, unit604).map((item) => `${item.buildingLabel}/${item.unit.label}`)
  assert.deepEqual(labels, ['Building 7/703'])
})
