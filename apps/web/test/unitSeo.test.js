import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sitemapUnitPaths, unitHead, unitHeads } from '../src/lib/unitSeo.js'

const photo = 'https://theprimedeveloper.com/media/images/a.jpg'
const unit = (label, status, extra) => ({ label, status, size: '1200', ...extra })
const property = (units, extra = {}) => ({
  slug: 'pow-leander',
  name: 'POW Leander',
  address: 'Leander, TX',
  image: 'https://theprimedeveloper.com/media/images/cover.jpg',
  detail: { floorPlans: { buildings: [{ building: 'Building 1', unitList: units }] }, ...extra },
})

test('a unit page names its own address, never the home page', () => {
  const p = property([unit('101+112', 'available', { images: [photo] })])
  const [building] = p.detail.floorPlans.buildings
  const head = unitHead(p, building, building.unitList[0])
  assert.equal(head.path, '/properties/pow-leander/units/building-1/101-112')
  assert.equal(head.title, 'Units 101 + 112, Building 1 at POW Leander | The Prime Developer')
  assert.match(head.description, /POW Leander, Leander, TX: 1,200 sq ft/)
  assert.equal(head.image, photo)
})

test('the baked text never states a status, which can change after a deploy', () => {
  const p = property([unit('101', 'available')])
  const { head } = unitHeads(p)[0]
  assert.doesNotMatch(`${head.title} ${head.description}`, /available|sold|leased/i)
  assert.equal(head.image, p.image)
})

test('an owner or tenant name is never put in the head', () => {
  const p = property([unit('101', 'sold', { tenant: 'Jane Private' })])
  assert.doesNotMatch(JSON.stringify(unitHeads(p)[0].head), /Jane/)
})

test('two units sharing an address give one page; one with no label gives none', () => {
  assert.equal(unitHeads(property([unit('101', 'sold'), unit(' 101 ', 'available'), unit('', 'available')])).length, 1)
})

test('the sitemap lists only units on offer that have a photo', () => {
  const units = [
    unit('1', 'available', { images: [photo] }),
    unit('2', 'available'),
    unit('3', 'sold', { images: [photo] }),
    unit('4', 'for-sale-with-tenant', { images: [photo] }),
  ]
  assert.deepEqual(sitemapUnitPaths(property(units)).map((path) => path.split('/').pop()), ['1', '4'])
  assert.deepEqual(sitemapUnitPaths(property(units, { seo: { noindex: true } })), [])
})
