import { test } from 'node:test'
import assert from 'node:assert/strict'
import { namedUnits, photoUnits } from '../../../scripts/lib/gallery-photos.mjs'

test('a gallery photograph names its units by folder or by alt text', () => {
  assert.deepEqual(namedUnits('/x/drive/units/cen-405-teddybearpediatrics/a.jpg'), ['405'])
  assert.deepEqual(namedUnits('/x/drive/units/cen-104-105-1-6-sangam/a.jpg'), ['104', '105'])
  assert.deepEqual(namedUnits('/x/g/a.jpg', 'Reagan Crossing Phase I, suite 110, 112, 114 storefront, Leander TX'), ['110', '112', '114'])
  assert.deepEqual(namedUnits('/x/drive/buildings/building-04/a.jpg', 'Building 4 at Centro Plaza'), [])
})

test('a combined unit takes the photographs of each of its parts, and nobody else does', () => {
  const unit = (label) => ({ label })
  const [combined, other] = [unit('104+105+106'), unit('1041')]
  const src = '/x/drive/units/cen-104-105-1-6-sangam/a.jpg'
  const found = photoUnits({ gallery: [src], detail: { floorPlans: { buildings: [{ unitList: [combined, other] }] } } })
  assert.deepEqual(found.get(combined), [src])
  assert.equal(found.has(other), false)
})
