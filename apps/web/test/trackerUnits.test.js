import test from 'node:test'
import assert from 'node:assert/strict'
import { applyTracker, contentUpdate, propertyUpdate } from '../../../scripts/lib/tracker-units.mjs'

const row = (label, status, more = {}) => ({ label, status, size: '1,000', tenant: '', images: [], ...more })
const detail = (...unitList) => ({ floorPlans: { buildings: [{ building: 'Building 4', units: unitList.length, unitList }] } })
const rowsOf = (d) => Object.fromEntries(d.floorPlans.buildings.flatMap((b) => b.unitList.map((u) => [u.label, u])))

test("the tracker's status wins, and a freed unit drops its tenant", () => {
  const rows = rowsOf(applyTracker('pow-leander', detail(row('410', 'leased', { tenant: 'Someone' }), row('400', 'available'))))
  assert.equal(rows['410'].status, 'available')
  assert.equal(rows['410'].tenant, '')
  assert.equal(rows['400'].status, 'coming-soon')
})

test('a unit the tracker does not know keeps what the sheet says', () => {
  const rows = rowsOf(applyTracker('pow-leander', detail(row('9999', 'leased', { tenant: 'Someone' }))))
  assert.deepEqual([rows['9999'].status, rows['9999'].tenant], ['leased', 'Someone'])
  assert.deepEqual(applyTracker('spur-plaza', detail(row('401', 'sold'))), detail(row('401', 'sold')))
})

test('links that lead nowhere are put right, and other text is left alone', () => {
  const property = {
    slug: 'reagan-crossing-phase-2',
    detail: { ...detail(), overview: { body: '[Phase I](/properties/reagan-crossing-phase-1), in [Leander](/leander). [All](/investors) /media/reagan-crossing-phase-1/a.jpg' } },
  }
  assert.equal(
    propertyUpdate(property).detail.overview.body,
    '[Phase I](/properties/reagan-crossing), in Leander. [All](/cap-properties) /media/reagan-crossing-phase-1/a.jpg',
  )
})

test("Building 8's photos leave Building 7, once", () => {
  const own = '/media/a/743c4284.jpg'
  const shipley = '/media/a/bb80b846-b0dd-41ec-87ee-ee655f6a04be.jpg'
  const property = {
    slug: 'reagan-crossing',
    detail: {
      floorPlans: {
        buildings: [
          { building: 'Building 7', unitList: [row('702', 'leased', { images: [own, shipley] })] },
          { building: 'Building 8', unitList: [] },
        ],
      },
      imageAlts: [{ src: '/media/b/0d928171-134c-4b0d-8ce2-01371e50820e.webp', alt: 'suite 702' }, { src: '/media/b/other.webp', alt: 'kept' }],
    },
  }
  const once = propertyUpdate(property).detail
  const twice = propertyUpdate({ ...property, detail: once }).detail
  for (const next of [once, twice]) {
    const rows = rowsOf(next)
    assert.deepEqual([rows['702'].images, rows['802'].images], [[own], [shipley]])
    assert.match(next.imageAlts[0].alt, /Building 8/)
    assert.equal(next.imageAlts[1].alt, 'kept')
  }
})

test('the footer gets the sales address and the empty social links, and nothing an admin set changes', () => {
  const content = {
    footer: { email: 'sales@primedevelopers.com', phone: '1', socials: [{ href: '#', label: 'Instagram' }, { href: '#', label: 'X' }, { href: 'https://facebook.com/mine', label: 'Facebook' }] },
    hero: { heading: 'Hello' },
  }
  const { footer, ...others } = contentUpdate(content)
  assert.deepEqual(others, {})
  assert.deepEqual([footer.email, footer.phone], ['sales@theprimedeveloper.com', '1'])
  assert.deepEqual(footer.socials.map((s) => [s.label, s.href.includes('://')]), [['Instagram', true], ['X', false], ['Facebook', true], ['YouTube', true]])
  assert.equal(footer.socials[2].href, 'https://facebook.com/mine')
  assert.deepEqual(contentUpdate({ footer }), {})
})
