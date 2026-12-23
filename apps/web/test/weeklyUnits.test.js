import assert from 'node:assert/strict'
import test from 'node:test'
import { weeklyUpdate, WEEKLY_SLUGS } from '../../../scripts/lib/weekly-units.mjs'

const property = (slug, buildings, detail = {}) => ({ slug, address: 'x', detail: { floorPlans: { buildings }, ...detail } })
const rowsOf = (update, name) => update.detail.floorPlans.buildings.find((b) => b.building === name).unitList
const find = (rows, label) => rows.find((r) => r.label === label)

test('a pair that is now two units: both keep the photographs, neither keeps the pair’s price', () => {
  const update = weeklyUpdate(
    property('centro-plaza', [{ building: 'Building 4', number: 4, unitList: [{ label: '402+404', status: 'available', size: '2,977', salePrice: '900000', images: ['a.jpg'], x: 10, y: 20 }] }]),
  )
  const rows = rowsOf(update, 'Building 4')
  assert.equal(find(rows, '402+404'), undefined)
  for (const [label, size] of [['402', '1,468'], ['404', '1,509']]) {
    const row = find(rows, label)
    assert.deepEqual([row.status, row.size, row.images, row.salePrice, row.x], ['available', size, ['a.jpg'], undefined, undefined])
  }
  assert.deepEqual(rows.map((r) => r.label), ['401', '402', '403', '404', '405', '406'])
})

test('two units that are now one: photographs are put together and the old rows go', () => {
  const update = weeklyUpdate(
    property('pow-lewisville', [{ building: 'Building 5', number: 5, unitList: [{ label: '501', status: 'sold', images: ['a.jpg'] }, { label: '503', status: 'sold', images: ['b.jpg'] }] }]),
  )
  const rows = rowsOf(update, 'Building 5')
  assert.equal(find(rows, '503'), undefined)
  assert.deepEqual([find(rows, '501').images, find(rows, '501').tenant, find(rows, '501').status], [['a.jpg', 'b.jpg'], 'Braeburn', 'leased'])
})

test('prices on a unit that stays are left alone, and a unit back on the market loses its tenant', () => {
  const update = weeklyUpdate(
    property('pow-lewisville', [{ building: 'Building 4', number: 4, unitList: [{ label: '403', status: 'leased', tenant: 'Old Tenant', salePrice: '635400' }] }]),
  )
  const row = find(rowsOf(update, 'Building 4'), '403')
  assert.deepEqual([row.status, row.tenant, row.salePrice, row.size], ['available', '', '635400', '2,118'])
})

test('one tenant with a whole building counts every unit in it', () => {
  const update = weeklyUpdate(property('pow-leander', []))
  assert.deepEqual([update.buildings, update.available], [81, 41])
})

test('land gets every lot, with its status, and new sizes in square feet', () => {
  const update = weeklyUpdate({ slug: 'rio-ranch-1-acre-lots', address: 'x', detail: { lots: { rows: [{ lot: 'A9', acres: 1.16, landSf: 50530 }] } } })
  assert.deepEqual([update.buildings, update.available], [55, 18])
  assert.equal(update.detail.lots.rows.find((r) => r.lot === 'A9').landSf, 54886)
})

test('running it twice changes nothing the second time', () => {
  for (const slug of WEEKLY_SLUGS) {
    const first = { slug, address: 'x', ...weeklyUpdate({ slug, address: 'x', detail: { floorPlans: { buildings: [] }, lots: { rows: [] } } }) }
    assert.deepEqual({ slug, ...weeklyUpdate(first) }, first, slug)
  }
})
