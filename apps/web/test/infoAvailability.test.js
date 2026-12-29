import assert from 'node:assert/strict'
import test from 'node:test'
import { NO_FILTERS, filterAvailability, filterOptions, propertyAvailability, statusCounts } from '../src/lib/infoAvailability.js'
import { hasInfoPage, hasInfoPhotos } from '../src/lib/infoSets.js'
import { buildingLinks, emptyInfo, groupLinks, isInfoLive, resolveInfo } from '../src/lib/propertyInfo.js'
import { withCountedTotals } from '../src/lib/unitTotals.js'

const withBuildings = (buildings, rest = {}) => ({ slug: 'plaza', detail: { floorPlans: { buildings }, ...rest } })

const plaza = withBuildings([
  {
    building: 'Building 4',
    units: 3,
    unitList: [
      { label: '402+404', status: 'available', size: '2977' },
      { label: '401', status: 'sold', size: '1,296' },
    ],
  },
  { building: 'Building 5', units: 20, unitList: [{ label: '501+512', status: 'leased', tenant: '22 Yards' }] },
  { building: 'Building 6', units: 0, unitList: [] },
])
const labels = (rows) => rows.map((row) => row.label)
const numbers = (options) => Object.fromEntries(options.map((o) => [o.label, o.count]))

/* ── rows ───────────────────────────────────────────────────────────── */

test('every unit is a row under its building, with the size, tenant and page it has', () => {
  const [four, five] = propertyAvailability(plaza).groups
  assert.deepEqual(four.rows[0], {
    key: 0,
    label: '402 + 404',
    count: 2,
    status: 'available',
    tag: 'Available',
    logo: null,
    logoDark: false,
    size: '2,977 sq ft',
    tenant: null,
    prices: [['Price', 'On request']],
    href: '/properties/plaza/units/building-4/402-404',
  })
  assert.equal(five.rows[0].tenant, '22 Yards')
})

test('a missing size, label or status is never blank text, a zero or a broken link', () => {
  const [group] = propertyAvailability(withBuildings([{ building: 'Building 1', unitList: [{ size: '0' }, { label: '102', size: '' }] }])).groups
  assert.deepEqual(
    group.rows.map(({ label, size, status, href }) => ({ label, size, status, href })),
    [
      { label: '', size: null, status: 'available', href: null },
      { label: '102', size: null, status: 'available', href: '/properties/plaza/units/building-1/102' },
    ],
  )
})

test('a tenant or price column exists only where some unit fills it', () => {
  assert.deepEqual(propertyAvailability(plaza).has, { tenant: true, price: false })
  const priced = withBuildings([{ building: 'Building 1', unitList: [{ label: '101', leasePrice: '28' }, { label: '102', status: 'sold' }] }])
  const { has, groups } = propertyAvailability(priced)
  assert.deepEqual(has, { tenant: false, price: true })
  assert.deepEqual(groups[0].rows.map((row) => row.prices), [[['Lease price', '$28 / SF / yr']], []])
})

test('prices carry the unit page’s own names: a sale total is not called a lease', () => {
  const property = withBuildings([{ building: 'Building 6', unitList: [{ label: '604', status: 'available', size: '3375', rate: '$995,625' }] }], {
    pricing: { units: { rows: [{ unit: '604, 606', building: '6', size: '3,375', salePrice: '$995,625', salePsf: '$295', lease: '$27', nnn: '$6' }] } },
  })
  assert.deepEqual(propertyAvailability(property).groups[0].rows[0].prices, [
    ['Sale price', '$995,625'],
    ['Lease price', '$27 / SF / yr'],
  ])
})

/* ── totals ─────────────────────────────────────────────────────────── */

test('the band’s totals are the property’s, in units and not in rows', () => {
  const { count } = propertyAvailability(plaza)
  const site = withCountedTotals(plaza)
  assert.deepEqual([count.total, count.available], [site.buildings, site.available])
  assert.deepEqual(numbers(statusCounts(count)), { Available: 2, Leased: 20, Sold: 1 })
})

test('one tenant with a whole building is one row standing for all its units', () => {
  const five = propertyAvailability(plaza).groups[1]
  assert.deepEqual([five.rows.length, five.rows[0].count, five.unlisted], [1, 20, 0])
})

test('units counted but not listed are said to be so, and a building with none is left out', () => {
  const typed = propertyAvailability(
    withBuildings([{ building: 'A', units: 4, unitList: [{ label: '1', status: 'sold' }, { label: '2', status: 'sold' }] }, { building: 'B', units: 8, available: 3 }, { building: 'C' }]),
  )
  assert.deepEqual(typed.groups.map((g) => [g.label, g.count.total, g.unlisted]), [['A', 4, 2], ['B', 8, 8]])
  assert.equal(typed.count.available, 3)
})

test('a status the site does not know is named, and not passed off as available', () => {
  const { count } = propertyAvailability(withBuildings([{ building: 'A', unitList: [{ label: '1', status: 'on-hold' }, { label: '2' }] }]))
  assert.deepEqual(numbers(statusCounts(count)), { Available: 1, 'On hold': 1 })
})

/* ── filters ────────────────────────────────────────────────────────── */

test('no filter shows everything', () => {
  const data = propertyAvailability(plaza)
  const { groups, shown } = filterAvailability(data, NO_FILTERS)
  assert.deepEqual([groups.length, shown], [2, 23])
})

test('a status filter keeps the matching rows and the buildings that have them', () => {
  const data = propertyAvailability(plaza)
  const available = filterAvailability(data, { status: 'available', group: '' })
  assert.deepEqual(available.groups.map((g) => [g.label, labels(g.rows)]), [['Building 4', ['402 + 404']]])
  assert.equal(available.shown, 2)
  assert.equal(filterAvailability(data, { status: 'leased', group: '' }).shown, 20)
  assert.deepEqual(filterAvailability(data, { status: 'leased', group: 'b0' }), { groups: [], shown: 0 })
})

test('each option says what choosing it would show with the other filter as it is', () => {
  const data = propertyAvailability(plaza)
  assert.deepEqual(numbers(filterOptions(data).status), { Available: 2, Leased: 20, Sold: 1 })
  assert.deepEqual(numbers(filterOptions(data).group), { 'Building 4': 3, 'Building 5': 20 })
  const picked = filterOptions(data, { status: 'sold', group: 'b0' })
  assert.deepEqual(numbers(picked.status), { Available: 2, Leased: 0, Sold: 1 })
  assert.deepEqual(numbers(picked.group), { 'Building 4': 1, 'Building 5': 0 })
})

/* ── lots, and nothing at all ───────────────────────────────────────── */

const land = {
  slug: 'land',
  detail: {
    floorPlans: { buildings: [] },
    lots: { rows: [{ lot: 'A3', acres: 2.35, landSf: 102366, status: 'available' }, { lot: '10', status: 'sold' }, { acres: 1 }] },
  },
}

test('land lists its lots with acres, square feet and status', () => {
  const data = propertyAvailability(land)
  assert.equal(data.kind, 'lots')
  assert.deepEqual(data.has.figures.map((f) => f.label), ['Acres', 'Square feet'])
  assert.deepEqual(data.groups[0].rows.map(({ label, status, figures }) => [label, status, figures.acres, figures.landSf]), [
    ['A3', 'available', '2.35', '102,366'],
    ['10', 'sold', null, null],
  ])
  assert.deepEqual([data.count.total, data.count.available], [withCountedTotals(land).buildings, withCountedTotals(land).available])
  assert.deepEqual(labels(filterAvailability(data, { status: 'sold', group: '' }).groups[0].rows), ['10'])
})

test('a lot price shows only where the record carries one', () => {
  const priced = { detail: { lots: { rows: [{ lot: 'A', acres: 1, landSf: 43560, price: 550000 }, { lot: 'B', acres: 1, landSf: 43560 }] } } }
  const { has, groups } = propertyAvailability(priced)
  assert.deepEqual(has.figures.map((f) => f.label), ['Acres', 'Square feet', 'Price'])
  assert.deepEqual(groups[0].rows.map((row) => row.figures.price), ['$550,000', null])
})

test('no units and no lots is no band', () => {
  for (const property of [null, {}, { detail: {} }, withBuildings([{ building: 'A', units: 8, unitList: [] }]), { detail: { lots: { rows: [] } } }]) {
    assert.equal(propertyAvailability(property), null)
  }
})

/* ── the info record ────────────────────────────────────────────────── */

test('a record saved before the band had words gets the default ones, and keeps its own', () => {
  const old = { published: true, name: 'Old', links: [{ label: 'Crexi', href: 'https://a.example' }] }
  assert.deepEqual(resolveInfo({ detail: { info: old } }, 'old', {}).units, emptyInfo().units)
  const own = { ...old, units: { tag: '', heading: 'Suites', body: '' } }
  assert.deepEqual(resolveInfo({ detail: { info: own } }, 'old', {}).units, own.units)
})

test('any property with a published record has a page, and one switched off does not', () => {
  for (const slug of ['pow-leander', 'spur-plaza', 'rio-ranch-1-acre-lots', 'a-property-added-tomorrow']) {
    const on = { slug, detail: { info: { published: true } } }
    const off = { slug, detail: { info: { published: false } } }
    assert.deepEqual([hasInfoPage(on), isInfoLive(resolveInfo(on, slug, {}))], [true, true])
    assert.deepEqual([hasInfoPage(off), isInfoLive(resolveInfo(off, slug, {}))], [false, false])
    assert.deepEqual([hasInfoPage({ slug, detail: {} }), isInfoLive(resolveInfo({ slug, detail: {} }, slug, {}))], [false, false])
  }
})

test('links without a group come first and unheaded, the rest under their headings in page order', () => {
  const link = (label, group) => ({ label, href: `https://${label}.example`, ...(group === undefined ? {} : { group }) })
  const grouped = groupLinks([link('tour', 'Media'), link('plain'), link('crexi', 'listings'), link('other', 'Press'), link('flyer', 'Documents'), { label: 'dead', group: 'Map' }])
  assert.deepEqual(grouped.map(({ group, links }) => [group, links.map((l) => l.label)]), [
    ['', ['plain']],
    ['Listings', ['crexi']],
    ['Documents', ['flyer']],
    ['Media', ['tour']],
    ['Press', ['other']],
  ])
  assert.deepEqual(groupLinks(undefined), [])
})

test('a building’s links need a label and an address', () => {
  assert.deepEqual(buildingLinks({ links: [{ label: 'Flyer', href: 'https://f.example' }, { label: 'Empty', href: '' }] }).length, 1)
  assert.deepEqual(buildingLinks({ label: 'Building 1' }), [])
})

test('a card offers photographs only where the info page has some', () => {
  const property = (info) => ({ slug: 'x', detail: { info } })
  assert.equal(hasInfoPhotos(property({ published: true, gallery: { images: [] }, buildings: { items: [{ label: 'Building 1', plan: 'p.png', photo: '' }] } })), false)
  assert.equal(hasInfoPhotos(property({ published: true, gallery: { images: [{ src: 'a.jpg' }] } })), true)
  assert.equal(hasInfoPhotos(property({ published: false, gallery: { images: [{ src: 'a.jpg' }] } })), false)
  assert.equal(hasInfoPhotos({ slug: 'x', detail: {} }), false)
})
