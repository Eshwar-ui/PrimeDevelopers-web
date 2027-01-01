import { test } from 'node:test'
import assert from 'node:assert/strict'
import { RENAMED, RENAMED_LOGOS, reviewProperty, reviewServices, toSF } from '../../../scripts/lib/website-review.mjs'
import { CHECKLIST } from '../../../scripts/lib/units-checklist.mjs'
import { hasLargeMark } from '../src/lib/units.js'

test('sizes read SF, and sentences about square footage are left', () => {
  assert.equal(toSF('Building area 12,543 sq ft.'), 'Building area 12,543 SF.')
  assert.equal(toSF('Drive-thru building, 4,910 sq. ft. with a lane'), 'Drive-thru building, 4,910 SF with a lane')
  assert.equal(toSF('Building area 23,012 sq ft. The sheet'), 'Building area 23,012 SF. The sheet')
  assert.equal(toSF('Sq ft of retail'), 'SF of retail')
  assert.equal(toSF('unit numbers, square footage and status'), 'unit numbers, square footage and status')
})

test('only the wrong tenant link is removed, and the record passed in is untouched', () => {
  const units = [{ label: '101', tenantUrl: 'https://velvomedia.com/' }, { label: '205', tenantUrl: 'https://example.com/', size: null }]
  const property = { id: 'x', detail: { floorPlans: { buildings: [{ unitList: units }] } } }
  const { next, changes } = reviewProperty(property)
  assert.deepEqual(next.detail.floorPlans.buildings[0].unitList, [{ label: '101', tenantUrl: '' }, units[1]])
  assert.equal(changes.length, 1)
  assert.equal(units[0].tenantUrl, 'https://velvomedia.com/')
  assert.equal(reviewProperty(next).changes.length, 0)
})

test('the home page card is renamed once', () => {
  const { next, changes } = reviewServices({ heading: 'H', items: [{ title: 'Franchise' }, { title: 'Invest', href: '/enterprise/invest' }] })
  assert.deepEqual(next, { heading: 'H', items: [{ title: 'Franchise' }, { title: 'CAP/Invest', href: '/enterprise/invest' }] })
  assert.equal(changes.length, 1)
  assert.equal(reviewServices(next).changes.length, 0)
})

test('the wrongly typed Centro units are corrected, and no other property is touched', () => {
  const detail = { floorPlans: { buildings: [{ unitList: [{ label: '102', tenantCategory: 'IT office' }, { label: '104+105+106', tenantCategory: 'IT office' }, { label: '905', tenantCategory: 'IT office' }] }] } }
  const { next, changes } = reviewProperty({ slug: 'centro-plaza', detail })
  assert.deepEqual(next.detail.floorPlans.buildings[0].unitList.map((u) => u.tenantCategory), ['Meat shop', 'Restaurant', 'IT office'])
  assert.equal(changes.length, 2)
  assert.equal(detail.floorPlans.buildings[0].unitList[0].tenantCategory, 'IT office')
  assert.equal(reviewProperty({ slug: 'other', detail }).changes.length, 0)
})

test('every renamed unit is in the checklist with a name and a logo', () => {
  for (const [slug, labels] of Object.entries(RENAMED)) {
    const rows = Object.values(CHECKLIST[slug]).flat()
    for (const label of labels) {
      const row = rows.find((r) => r.label === label)
      assert.ok(row?.business && row.logo, `${slug} ${label}`)
    }
  }
})

test('names and logos change only on the renamed units, once, and only when logos are given', () => {
  const unitList = [{ label: '605', tenant: 'Old', status: 'sold' }, { label: '601', tenant: 'Kept' }]
  const property = { slug: 'centro-plaza', detail: { floorPlans: { buildings: [{ building: 'Building 6', unitList }] } } }
  const logos = Object.fromEntries(RENAMED_LOGOS.map((name) => [name, `/${name}.png`]))
  assert.equal(reviewProperty(property).changes.length, 0)
  const { next, changes } = reviewProperty(property, logos)
  const [renamed, kept] = next.detail.floorPlans.buildings[0].unitList
  assert.equal(renamed.tenant, 'Fluff Studio')
  assert.match(renamed.logo, /fluff-studio/)
  assert.equal(renamed.status, 'sold')
  assert.equal(kept.tenant, 'Kept')
  assert.equal(changes.length, 1)
  assert.equal(unitList[0].tenant, 'Old')
  assert.equal(reviewProperty(next, logos).changes.length, 0)
  assert.throws(() => reviewProperty(property, {}), /no picture/)
})

test('units of 5,000 SF or more carry the larger mark', () => {
  assert.equal(hasLargeMark({ size: '5,000 SF' }), true)
  assert.equal(hasLargeMark({ size: '4,999 SF' }), false)
  assert.equal(hasLargeMark({}), false)
})

test('707 to 720 become fourteen units, each with its own size, photos and 3D shape', async () => {
  const { findUnitBySlugs } = await import('../src/lib/units.js')
  const photo = (n) => `https://site.test/media/images/x/units/cen-${n}/a.webp`
  const run = (label, from, to, size) => ({ label, size, status: 'available', images: Array.from({ length: to - from + 1 }, (_, i) => photo(from + i)) })
  const unitList = [{ label: '701 to 706', status: 'sold' }, run('707 to 714', 707, 714, '8,852'), run('715 to 720', 715, 720, '8,236')]
  const binding = (unitLabel) => ({ unitLabel, buildingLabel: 'Building 7' })
  const record = {
    slug: 'centro-plaza',
    detail: {
      floorPlans: { buildings: [{ building: 'Building 7', units: 3, available: 2, unitList }] },
      siteModel: { unitBindings: { 'B7-701_to_706-701': binding('701 to 706'), 'B7-707_to_714-709': binding('707 to 714') } },
    },
  }
  const { next } = reviewProperty(record)
  const [building] = next.detail.floorPlans.buildings
  const offices = building.unitList.slice(1)
  assert.deepEqual(offices.map((u) => u.label), Array.from({ length: 14 }, (_, i) => String(707 + i)))
  assert.equal(offices.reduce((sum, u) => sum + Number(u.size.replace(',', '')), 0), 8852 + 8236)
  assert.ok(offices.every((u) => u.images.length === 1 && u.images[0] === photo(u.label)))
  assert.deepEqual([building.units, building.available], [15, 14])
  assert.deepEqual(next.detail.siteModel.unitBindings, { 'B7-701_to_706-701': binding('701 to 706'), 'B7-707_to_714-709': binding('709') })
  // An address saved before the split still opens, and a second run changes nothing.
  assert.equal(findUnitBySlugs(next, 'building-7', '707-to-714').unit.label, '707')
  assert.equal(findUnitBySlugs(next, 'building-7', '701-to-706').unit.label, '701 to 706')
  assert.deepEqual(reviewProperty(next).changes, [])
})
