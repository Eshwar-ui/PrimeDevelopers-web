// The client's units checklist laid over a record (scripts/lib/units-checklist.mjs).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CHECKLIST, applyChecklist } from '../../../scripts/lib/units-checklist.mjs'
import { UNIT_OFFERS, UNIT_STATUSES } from '../src/lib/unitStatus.js'

const logos = new Proxy({}, { get: (_, name) => `/media/images/${String(name)}.png` })
const reagan = (unitList, unitBindings = {}) => ({
  slug: 'reagan-crossing',
  detail: { siteModel: { unitBindings }, floorPlans: { buildings: [{ building: 'Building 2', unitList }] } },
})
const rows = (p) => applyChecklist(p, logos).next.detail.floorPlans.buildings[0].unitList

test('every row uses a status and a wording the site knows, and only an available one is on offer', () => {
  const known = new Set(UNIT_STATUSES.map((s) => s.value))
  for (const row of Object.values(CHECKLIST).flatMap((b) => Object.values(b).flat())) {
    assert.ok(known.has(row.status), row.label)
    if (row.offer) assert.ok(UNIT_OFFERS.includes(row.offer), row.offer)
    assert.equal(Boolean(row.offer), row.status === 'available', row.label)
  }
})

test('a shared row splits by business: each keeps its own photograph, tracker unit and shape', () => {
  const property = reagan(
    [{ label: '204+214', status: 'sold', images: ['a.jpg', 'b.jpg'], x: 0.5, y: 0.5, trackerUnitIds: ['t204', 't214'] }],
    { 'B2-204_214-1': { buildingLabel: 'Building 2', unitLabel: '204+214' }, 'B2-204_214-2': { buildingLabel: 'Building 2', unitLabel: '204+214' } },
  )
  const [first, second] = rows(property)
  assert.deepEqual([first.label, second.label], ['204', '214'])
  assert.deepEqual([first.images, second.images], [['a.jpg'], ['b.jpg']])
  assert.deepEqual([first.trackerUnitIds, second.trackerUnitIds], [['t204'], ['t214']])
  assert.deepEqual([first.trackerSplit, second.tenant, second.publishTenant], [true, 'LeapX', true])
  assert.deepEqual([first.x, second.x], [0.5, null])
  const { unitBindings } = applyChecklist(property, logos).next.detail.siteModel
  assert.deepEqual(Object.values(unitBindings).map((b) => b.unitLabel), ['204', '214'])
})

test('a stored name the checklist does not publish stays private on a sold unit and goes from one on offer', () => {
  const [sold] = rows(reagan([{ label: '208', status: 'leased', tenant: 'A Buyer LLC', publishTenant: true }]))
  assert.deepEqual([sold.status, sold.tenant, 'publishTenant' in sold], ['sold', 'A Buyer LLC', false])
  const record = { slug: 'pow-leander', detail: { floorPlans: { buildings: [{ building: 'Building 2', unitList: [{ label: '200', status: 'sold', tenant: 'A Buyer LLC' }] }] } } }
  const [offered] = applyChecklist(record, logos).next.detail.floorPlans.buildings[0].unitList
  assert.deepEqual([offered.status, offered.tenant, offered.offer], ['available', '', 'For Sale and For Lease'])
})

test('running it twice changes nothing more', () => {
  const once = applyChecklist(reagan([{ label: '200+202', status: 'sold', images: ['a.jpg'] }]), logos).next
  assert.deepEqual(applyChecklist(once, logos).next, once)
})
