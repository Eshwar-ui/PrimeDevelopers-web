// What Prime Tracker says about each unit, read from its Units pages on 23 Dec 2026.
//
// The tracker decides a unit's status. The client's weekly sheets
// (weekly-units.mjs) decide what the tracker does not hold: which units exist
// and how they are laid out, their sizes, and who trades in the leased ones.
// `propertyUpdate` is the two together, and what the site should be given.
//
// Only Centro Plaza is linked to the tracker, so for the others this is a copy
// of one day. Status only: the tracker's buyers, prices and tenant names are
// private and are not here.
//
// Left out on purpose, because they do not name a unit on the site:
// - Leander Building 3, and 409, 411, 417 and 419 in Building 4: the tracker
//   still has the old numbers (301 to 320), the building now runs 300 to 395;
// - records that repeat others, such as Reagan Crossing II 902 (902A + 902B), and
//   one that is not a unit;
// - Lewisville 503 and Rio Ranch A2 and D5, which no plan shows.
import { unitLabelParts } from '../../apps/web/src/lib/units.js'
import { withCountedTotals } from '../../apps/web/src/lib/unitTotals.js'
import { weeklyUpdate } from './weekly-units.mjs'

const TRACKER = {
  'centro-plaza': {
    available: '603 604 607 609 611 613 614 616 618 619 707 TO 714 715 TO 720 805 807 809 811 813 815 902 904 1001 1002',
    leased: '605 701 TO 706',
    sold: '101 102 103 104 105 106 201 202 203 204 205 206 301 302 303 304 305 306 401 402 404 403 405 406 501 TO 509 601 602 606 608 610 612 615 617 620 801 802 803 804 806 808 810 812 814 816 817 818 819 820 901 903 905 906 907 908 1003 1004 1005 1006 1007 1008 1009',
  },
  'reagan-crossing': {
    leased: '300 302 305 700 701 702',
    sold: '100 102 104 106 108 110 112 114 200 202 204 214 206 208 210 212 303 306 307 308 309 310 401 402 403 404 405 406 407 408 409 410 412 500 501 502 503 504 505 506 507 508 509 510 511 512 513 514 515 516 517 519 601 800 801 802',
  },
  'reagan-crossing-phase-2': {
    available: '902A 1109 1116 1209 1212 1216',
    leased: '902B 1102',
    sold: '901 1001 1002 1101 1103 1104 1105 1106 1107 1108 1110 1111 1112 1113 1114 1115 1201 1202 1203 1204 1205 1206 1207 1208 1210 1211 1213 1214 1215',
  },
  'pow-leander': {
    available: '101 112 200 205 210 215 220 225 230 235 240 245 250 255 260 265 270 275 280 285 290 295 410 425 435 445 510',
    'coming-soon': '400 420 430 440 450 455 460',
    sold: '415',
  },
  'pow-lewisville': {
    available: '111 207 306 308 310 505 507',
    'coming-soon': '402 404 501 511',
    sold: '101 102 103 104 105 106 107 108 109 110 112 114 116 118 201 202 203 204 205 206 208 209 210 211 212 213 214 215 216 301 302 303 304 305 307 309 312 314 401 403 405 406 407 408 409 410 411 412 413 414 415 416 502 504 506 508 509 510 512 513 514 515 516 517 518',
  },
  'pow-lewisville-phase-ii': {
    available: '601 602 603 604 605 606 607 608 609 611 701 702 703 704 705 706 707 708 709 710 711 712',
  },
  'rio-ranch-1-acre-lots': {
    available: 'A3 A4 A5 A6 A7 A8 A9 A10 A11 A12 A13 B6 D9 D10 D11 D12 D15 D16',
    sold: 'B1 B2 B3 B4 B5 B7 B8 B9 B10 B11 B12 C1 C2 C3 C4 C5 C6 C7 C8 D1 D2 D3 D4 D6 D7 D8 D13 D14 E1 E2 E3 E4 E5 E6 E7 E8 E9',
  },
}

// In the tracker and on no sheet. They have a size and a number there.
const ONLY_IN_TRACKER = {
  'reagan-crossing': { 'Building 4': { 412: '865' }, 'Building 8': { 800: '1,289', 801: '1,385', 802: '1,817' } },
}

const key = (label) => String(label ?? '').trim().toUpperCase()

/** `{ '402': 'sold' }` for one property. */
const statusesOf = (slug) =>
  new Map(Object.entries(TRACKER[slug] ?? {}).flatMap(([status, units]) => units.split(' ').map((unit) => [unit, status])))

/** `row` with the tracker's status, or as it is where the tracker has no single answer for it. */
function followTracker(row, label, statuses) {
  const said = [...new Set(unitLabelParts(label).map((part) => statuses.get(key(part))))]
  if (said.length !== 1 || !said[0] || said[0] === row.status) return row
  const free = said[0] === 'available' || said[0] === 'coming-soon'
  // A lot has no tenant field, and does not gain one.
  return { ...row, status: said[0], ...(free && 'tenant' in row ? { tenant: '' } : {}) }
}

export function applyTracker(slug, detail) {
  const statuses = statusesOf(slug)
  if (!statuses.size) return detail
  const next = { ...detail }
  if (detail.floorPlans?.buildings) {
    const buildings = detail.floorPlans.buildings.map((building) => {
      const rows = building.unitList ?? []
      const missing = Object.entries(ONLY_IN_TRACKER[slug]?.[building.building] ?? {}).filter(([label]) => !rows.some((row) => row.label === label))
      const unitList = [...rows, ...missing.map(([label, size]) => ({ label, status: 'sold', size, tenant: '', images: [] }))]
        .map((row) => followTracker(row, row.label, statuses))
        .sort((a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true }))
      const suites = (list) => list.reduce((sum, row) => sum + Math.max(1, unitLabelParts(row.label).length), 0)
      return {
        ...building,
        unitList,
        // One tenant's whole building is one row and a typed unit count. Once free
        // it is offered as listed, not as that many units.
        units: unitList.every((row) => row.status === 'available') ? suites(unitList) : Math.max(Number(building.units) || 0, suites(unitList)),
        available: suites(unitList.filter((row) => row.status === 'available')),
      }
    })
    next.floorPlans = { ...detail.floorPlans, buildings }
  }
  if (detail.lots?.rows) next.lots = { ...detail.lots, rows: detail.lots.rows.map((row) => followTracker(row, row.lot, statuses)) }
  return next
}

// Links in the property text that lead nowhere, and two that lead to somebody
// else's listing. Each is [property or null for any, from, to].
const LINK_FIXES = [
  [null, '](/investors)', '](/cap-properties)'],
  [null, '](/projects/', '](/properties/'],
  [null, '](/properties/reagan-crossing-phase-1)', '](/properties/reagan-crossing)'],
  // There is no Leander page. The words stay, without the link.
  [null, "[Leander's commercial real estate growth](/leander)", "Leander's commercial real estate growth"],
  [null, '[Leander](/leander)', 'Leander'],
  // LoopNet 22144421 is now another broker's, and 37428443 is Buildings 4 and 5,
  // which are Phase I. Building 7's own listing is the one on the Bitly page.
  ['pow-lewisville', 'https://www.loopnet.com/Listing/2601-Tx-121-Lewisville-TX/22144421/', 'https://www.loopnet.com/Listing/2601-E-State-Highway-121-Lewisville-TX/37428443/'],
  ['pow-lewisville-phase-ii', 'https://www.loopnet.com/Listing/2601-E-State-Highway-121-Lewisville-TX/37428443/', 'https://www.loopnet.com/Listing/2601-E-State-Hwy-121-Lewisville-TX/37428508/'],
]

function fixLinks(slug, detail) {
  const text = LINK_FIXES.filter(([only]) => !only || only === slug).reduce(
    (json, [, from, to]) => json.replaceAll(JSON.stringify(from).slice(1, -1), JSON.stringify(to).slice(1, -1)),
    JSON.stringify(detail),
  )
  return JSON.parse(text)
}

// Photographs filed under the wrong unit. The tracker calls Building 8's suites 800
// to 802, but the doors there carry 701 and 702 again, so its two tenants' pictures
// were put on Building 7. Each photo shows its own building number and sign.
// [property, photo, unit it is on, unit it shows]
const PHOTO_MOVES = [
  ['reagan-crossing', '34736ebb-bd36-4a55-a3ca-4961dca6b631', '701', '801'], // 15237, Dumpling King
  ['reagan-crossing', 'bb80b846-b0dd-41ec-87ee-ee655f6a04be', '702', '802'], // 15237, Shipley Do-Nuts
]

// Picture descriptions that name the wrong suite or building, for the same reason.
const PHOTO_TEXT = {
  '1fe784b1-4bf0-4859-bdab-ee000ae22a4b': 'Dumpling King storefront in Building 8 at Reagan Crossing Phase I, Leander TX',
  '4bdaaf42-9ea1-4e95-b55d-dc94c2a0279f': 'Shipley Do-Nuts drive-thru in Building 8 at Reagan Crossing Phase I, Leander TX',
  '065517c8-eedd-41b2-8463-646b4c0e1b5a': 'Building 8 at Reagan Crossing Phase I, with Shipley Do-Nuts and Dumpling King, Leander TX',
  'b8792157-451f-4d57-ac47-aa097f59cb49': 'Building 8 at Reagan Crossing Phase I, with Shipley Do-Nuts and Dumpling King, Leander TX',
  '0d928171-134c-4b0d-8ce2-01371e50820e': 'Shipley Do-Nuts storefront in Building 8 at Reagan Crossing Phase I, Leander TX',
  'd0f4a16a-cf5d-40c7-adf2-31436424de4d': 'Building 5 corner storefront at POW Lewisville',
}

function fixPhotos(slug, detail) {
  const next = { ...detail }
  if (Array.isArray(detail.imageAlts)) {
    next.imageAlts = detail.imageAlts.map((image) => {
      const id = Object.keys(PHOTO_TEXT).find((photo) => String(image.src).includes(photo))
      return id ? { ...image, alt: PHOTO_TEXT[id] } : image
    })
  }
  const moves = PHOTO_MOVES.filter(([only]) => only === slug)
  const buildings = detail.floorPlans?.buildings
  if (!moves.length || !buildings) return next
  const units = buildings.flatMap((building) => building.unitList ?? [])
  const images = new Map()
  for (const [, photo, from, to] of moves) {
    const source = units.find((unit) => unit.label === from)
    const target = units.find((unit) => unit.label === to)
    const url = (source?.images ?? []).find((src) => src.includes(photo))
    if (!url || !target) continue // moved already, or no unit to put it on
    images.set(from, (images.get(from) ?? source.images).filter((src) => src !== url))
    images.set(to, [...(images.get(to) ?? target.images ?? []), url])
  }
  next.floorPlans = {
    ...detail.floorPlans,
    buildings: buildings.map((building) => ({
      ...building,
      unitList: (building.unitList ?? []).map((unit) => (images.has(unit.label) ? { ...unit, images: images.get(unit.label) } : unit)),
    })),
  }
  return next
}

// The footer and contact page: the sales address on every one of the client's
// Bitly pages, and the accounts their property pages already link to. Only an
// empty link is filled; one an admin has set is left alone.
const SALES_EMAIL = 'sales@theprimedeveloper.com'
const ACCOUNTS = {
  Instagram: 'https://www.instagram.com/theprimedeveloper_official/',
  Facebook: 'https://www.facebook.com/profile.php?id=61557388995595',
  YouTube: 'https://www.youtube.com/@theprimedeveloper6986',
}

/** The stored `footer` and `contact_page` sections that need a change, by name. */
export function contentUpdate(content) {
  const empty = (href) => !href || String(href).trim() === '#'
  const withAccounts = (socials) => {
    const filled = (socials ?? []).map((s) => (empty(s.href) && ACCOUNTS[s.label] ? { ...s, href: ACCOUNTS[s.label] } : s))
    const missing = Object.keys(ACCOUNTS).filter((label) => !filled.some((s) => s.label === label))
    return [...filled, ...missing.map((label) => ({ label, href: ACCOUNTS[label] }))]
  }
  const next = {}
  if (content.footer) {
    const { email } = content.footer
    next.footer = { ...content.footer, email: /@primedevelopers\.com$/i.test(email ?? '') ? SALES_EMAIL : email, socials: withAccounts(content.footer.socials) }
  }
  if (content.contact_page) next.contact_page = { ...content.contact_page, socials: withAccounts(content.contact_page.socials) }
  return Object.fromEntries(Object.entries(next).filter(([name, data]) => JSON.stringify(data) !== JSON.stringify(content[name])))
}

/** The weekly update with the tracker's statuses. Same arguments and result as `weeklyUpdate`. */
export function propertyUpdate(property, model = null, planImages = null) {
  const weekly = weeklyUpdate(property, model, planImages)
  const next = withCountedTotals({ ...property, ...weekly, detail: fixPhotos(property.slug, fixLinks(property.slug, applyTracker(property.slug, weekly.detail))) })
  return { ...weekly, detail: next.detail, buildings: next.buildings, sold: next.sold, available: next.available }
}
