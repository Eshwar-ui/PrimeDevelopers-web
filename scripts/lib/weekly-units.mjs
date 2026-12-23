// The unit and lot lists on the client's weekly pages (theprimedeveloper.info/m/Projects)
// as read on 23 Dec 2026, and how to put them on a property record.
//
// Pure: `weeklyUpdate(property, model)` returns the new `{ address, buildings,
// sold, available, detail }` and never touches anything else. Prices are not
// read and not changed. Photographs, pins, prices and everything else on a unit
// row stay with it.
//
// Status letters: A available, L leased, S sold, C coming soon. The pages mark
// some units "under contract"; the site has no such status and shows them as
// sold, which is what the tracker sync does too.
import { withCountedTotals } from '../../apps/web/src/lib/unitTotals.js'

const STATUS = { A: 'available', L: 'leased', S: 'sold', C: 'coming-soon' }
const norm = (value) => String(value ?? '').trim().toLowerCase()
const parts = (label) => String(label ?? '').split('+').map((p) => p.trim()).filter(Boolean)
const sf = (n) => Number(n).toLocaleString('en-US')

/**
 * One building as text, one unit per line: `label status [size] [tenant…]`.
 * `-` for a size leaves whatever the record has.
 */
const units = (text) =>
  text.trim().split('\n').map((line) => {
    const [label, status, size, ...tenant] = line.trim().split(/\s+/)
    if (status !== 'KEEP' && !STATUS[status]) throw new Error(`No status for "${line.trim()}"`)
    return { label: label.replaceAll('_', ' '), status: STATUS[status], size: size && size !== '-' ? sf(size) : null, tenant: tenant.join(' ') }
  })
/** A run of units that share a status: `101:4327 102:3420`. */
const all = (status, text) =>
  text.trim().split(/\s+/).map((u) => {
    const [label, size = '-'] = u.split(':')
    return `${label} ${status} ${size}`
  }).join('\n')
const keep = 'KEEP' // sizes only: the page says nothing newer about the status

const WEEKLY = {
  'centro-plaza': {
    1: units(`
      101 L 1281 SPOT Fusion Kitchen
      102 S 1468
      103 S 1511
      104 S 1509
      105 S 1441
      106 S 1291`),
    2: units(`
      201+202 S 2764
      203+204 L 3020 BrickerZ Club
      205 S 1441
      206 S 1291`),
    3: units(all(keep, '301+302+303:4275 304+305+306:4241')),
    4: units(`
      401 S 1296
      402 A 1468
      403 S 1511
      404 A 1509
      405 S 1441
      406 S 1291`),
    6: units(`
      605 L 1057 Kids Activity Studio
      614 S 1042
      616 S 1057
      618 S 1059`),
  },
  // Building 7 has no sheet. Its tenants are the ones in the site's own CAP listings
  // (data/capListings.js), and the page has a photo of the Seven Oaks sign.
  'reagan-crossing': {
    1: units(all(keep, '104+106:2925 108+110+112+114:6704')),
    2: units(all(keep, '200+202:3572 204+214:2870')),
    3: units(`
      300 L - The Brass Tap
      302 S
      303 A
      305 S`),
    5: units(`519 S 1285`),
    7: units(`
      700 L 1477 Mohey Manyavar
      701 L 1573 Mohey Manyavar
      702 L 1804 Seven Oaks Coffee`),
  },
  'reagan-crossing-phase-2': {
    9: units(`
      901 S 4301
      902A A 1276
      902B L 1219 Jeremiah's Italian Ice`),
    10: units(`
      1001 S 3033
      1002 S 2466`),
    11: units(`
      1101 L - Liquor Cabinet
      1102 L - Liquor Cabinet
      1103 S 1282
      1108 L - Smoke Shop
      1112 S 1377
      1116 A 2309`),
    12: units(`
      1201 L - Srishti
      1215 S 1415`),
  },
  'pow-leander': {
    1: units(`101+112 L - 22 Yards`),
    2: units(`
      200 A 1579
      205 L 1579 Mango Mango
      ${all('A', '210:1650 215:1650 220:1650 225:1650 230:1650 235:1650 240:1650 245:1650 250:1650 255:1650 260:1650 265:1650 270:1650 275:1650 280:1650 285:1650 290:2249 295:2369')}`),
    3: units(`
      ${all('A', '300:2369 310:1650 315:1650 320:1650 330:1650 340:1650 350:1650 365:1650 370:1650 380:1650 390:2369 395:2249')}
      305 L 2369 R1 Hail Damage
      325 L 1650 BritePro
      335 L 1650 Three Wheels Strength
      345 L 1650 IT consultancy
      355 L 1650 Dance studio
      360 L 1650 Car wrapping
      375+385 L 3300 LEGO`),
    4: units(`
      ${all('A', '400:2369 420:1650 430:1650 440:1650 450:1650 460:1650 470:1650 475:1650 480+490:2679')}
      ${all('S', '405:2249 415:1650 425:1650 435:1650 445:1650 455:1650 465:1650')}
      410 L 1650 Perfect Posture
      485+495 L 2679 Qamaria`),
    5: units(`510 L 5850 Bawarchi Indian Cuisine`),
  },
  'pow-lewisville': {
    1: units(all(keep, '101:4327 102:3420 103:1738 104:1412 105:1412 106:1738 107:1738 108:1412 109:1412 110:1738 111:2100 112:1412 114:1738 116:1412 118:2014')),
    2: units(all(keep, '201:1652 202:1490 203:1412 204:1210 205:1412 206:1210 207:1738 208:1490 209:1412 210:1210 211:1738 212:1490 213:1412 214:1210 215:1738 216:1490')),
    3: units(all(keep, '301:3460 302:1961 303:1412 304:1210 305:1738 306:1490 307:1412 308:1210 309:1652 310:1490 312:1210 314:1490')),
    4: units(`
      ${all('S', '401:2478 402:2235 404:1815 405:2118 406:1815 407:2607 408:2235 409:2118 410:1815 411:2607 412:2235 413:2118 414:1815 415:2607 416:2235')}
      403 A 2118`),
    5: units(`
      501 L 5530 Braeburn
      513+515 L 3150 Harvest Depot
      516 L 1815 N & S
      ${all('S', '502:3777 504:1815 505:2607 506:2235 507:2118 508:1815 509:2607 510:2235 511:2118 512:1815 514:2235 517:2435 518:2235')}`),
  },
  'spur-plaza': {
    1: units(`
      R100 C 1350
      ${all('S', 'R102 R104 R106 R108 R110 R112')}
      ${all('C', 'O200:1350 O202:1204 O204:1724 O206:1513 O208:1087 O210:1133 O212:1160')}`),
    2: units(`
      ${all('C', '201:2550 202:2550 203:1650 205:1650 206:1650 207:1650 208:1650 209:1650 210:1650 211:1650 212:1650 213:1650 214:1650 215:2550 216:2488')}
      204 S 1650`),
    4: units(all('C', '401:3056 402:3456 403:1650 404:1650 405:1650 406:1650 407:1650 408:1650 409:1650 410:1650 411:1650 412:1650 413:1650 414:2488 415:2550')),
    6: units(`
      ${all('C', 'R600:3236 R602:1170 R604:1170 R606:1170 R608:1200 R610:1200 R612:970 R618:3100')}
      R614+R616 S`),
  },
}

// Rows the pages do not have. Their photographs go to the row that covers the space.
const GONE = {
  'reagan-crossing-phase-2': { 9: { 902: '902A' } },
  'pow-lewisville': { 5: { 503: '501' } },
  'pow-leander': { 5: { 500: '510' } },
}

// How many units a building has where its rows cannot say: one tenant has all
// of Leander Building 1, listed as a single row.
const UNIT_COUNT = { 'pow-leander': { 1: 20 } }

// Where each Spur Plaza unit sits on its sheet, in percent. There is no 3D file
// for Spur Plaza, so the sheets are its plan. Each pin covers the unit's own
// printed number and leaves the printed size to be read.
const at = (x, text) => Object.fromEntries(text.split(' ').map((pin) => [pin.split(':')[0], [x, Number(pin.split(':')[1])]]))
const PINS = {
  'spur-plaza': {
    1: {
      ...at(31, 'R100:19.8'), ...at(40, 'R102:34 R104:45 R106:56.8'), ...at(46, 'R108:66.5 R110:77.5 R112:88'),
      ...at(78.5, 'O200:19.6'), ...at(80.7, 'O202:31.6 O204:42.4 O206:54.4'), ...at(81, 'O208:64.2 O210:75'), ...at(90, 'O212:86.8'),
    },
    2: {
      ...at(46.3, '216:14.4 214:28 212:36.8 210:47.5 208:56.7 206:68 204:79 202:90.5'),
      ...at(69, '215:14.3 213:27.4 211:37.5 209:47.7 207:57.3 205:67.2 203:77.3 201:90.2'),
    },
    4: {
      ...at(42, '414:13.1 412:27 410:35.3 408:46 406:54.6 404:65.5 402:79.5'),
      ...at(67.2, '415:13.8 413:26.4 411:35.5 409:46 407:54.6 405:65 403:74.8 401:88'),
    },
    6: at(58.3, 'R618:18.5 R614+R616:38 R612:42.8 R610:48.9 R608:55.1 R606:61.2 R604:67.4 R602:73.3 R600:82.4'),
  },
}

const ACRE = {
  available: 'A3:2.35 A4:1.31 A5:1 A6:1 A7:1 A8:1.16 A9:1.26 A10:1 A11:1.06 A12:1.12 A13:1.04 B6:1 D9:1.01 D10:1 D11:1 D12:1 D15:1.44 D16:1.21',
  sold: 'B1:1.09 B2:1.04 B3:1.11 B4:1.02 B5:1 B7:1 B8:1 B9:1 B10:1 B11:1 B12:1 C1:1 C2:1 C3:1 C4:1 C5:1 C6:1 C7:1 C8:1 D1:1 D2:1 D3:1 D4:1.12 D6:1.06 D7:1 D8:1.01 D13:1.03 D14:1 E1:1.04 E2:1 E3:1.14 E4:1.08 E5:1.03 E6:1 E7:1.13 E8:1.10 E9:1.07',
}
const COMMERCIAL = {
  available: 'C9:7.39 C10:3.86 C11:5.05 G1:1.53 G4:1.11 G5:2.39 H1:1.25 H2:1.24',
  sold: 'C12:4.01 C13:3.27 C14:6.32 F1:8 G2:1.27 G3:1.09 10:4.86',
}
const LOTS = { 'rio-ranch-1-acre-lots': ACRE, 'rio-ranch-commercial-lots': COMMERCIAL }

const ADDRESS = {
  'pow-lewisville': '2601 State Hwy 121, Lewisville, TX 75056',
  'pow-lewisville-phase-ii': '2601 State Hwy 121, Lewisville, TX 75056',
  'rio-ranch-commercial-lots': '3351 CR 258, Liberty Hill, TX 78642',
}
const KICKER = {
  'reagan-crossing-phase-2': 'Mixed-Use · 15101 Ronald Reagan Blvd, Leander, TX 78641',
  'rio-ranch-1-acre-lots': 'Land · 1 Acre Lots · 3150 CR 258, Liberty Hill, TX 78642',
  'rio-ranch-commercial-lots': 'Land · Commercial Lots · 3351 CR 258, Liberty Hill, TX 78642',
}

// Degrees that turn each model so true north is at the top (the compass needs it).
// Worked out against OpenStreetMap: Ronald Reagan Blvd runs at 340.4 degrees past
// Reagan Crossing and 343.3 past Leander; Rio Ranch's two roads fit the map to 5 m.
const NORTH = {
  'centro-plaza': 19.8,
  'reagan-crossing': 289.6,
  'reagan-crossing-phase-2': 289.6,
  'pow-leander': 16.7,
  'pow-lewisville': 0,
  'pow-lewisville-phase-ii': 0,
  'rio-ranch-1-acre-lots': 291.8,
  'rio-ranch-commercial-lots': 291.8,
}

// ── applying ────────────────────────────────────────────────────────────────

const byLabel = (a, b) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true })
const photosOf = (rows) => [...new Set(rows.flatMap((row) => row.images ?? []).filter(Boolean))]

/** The tracker ids of these unit numbers. A row lists its ids in the order of its label's parts. */
function trackerIdsOf(rows, wanted) {
  return rows.flatMap((row) => {
    const numbers = parts(row.label).map(norm)
    const ids = row.trackerUnitIds ?? []
    return ids.length === numbers.length ? ids.filter((_, i) => wanted.includes(numbers[i])) : []
  })
}

function updateUnits(rows, list, gone = {}) {
  const next = rows.map((row) => ({ ...row }))
  const used = new Set()
  for (const unit of list) {
    const wanted = parts(unit.label).map(norm)
    let row = next.find((r) => norm(r.label) === norm(unit.label))
    // The rows this one continues: split out of a pair, or a pair put together.
    const from = rows.filter(
      (r) => norm(r.label) !== norm(unit.label) && (parts(r.label).some((p) => wanted.includes(norm(p))) || norm(gone[r.label]) === norm(unit.label)),
    )
    if (!row) {
      row = { images: [], ...from[0], label: unit.label, tenant: '' }
      // Half a pair is not the pair: its price, size and pin were for both.
      for (const key of ['size', 'leasePrice', 'salePrice', 'soldPrice', 'rate', 'x', 'y', 'trackerUnitIds', 'tracker', 'trackerOverrides', 'description']) if (from.length) delete row[key]
      // Its own link to the tracker. Where the tracker has the pair as one sale,
      // the next sync lists them as one row again, photographs and 3D shapes too.
      const ids = trackerIdsOf(from, wanted)
      if (ids.length) row.trackerUnitIds = ids
      next.push(row)
    }
    // A unit on the client's page is on the website, even one switched off in the admin.
    delete row.hidden
    const photos = photosOf([row, ...from])
    if (photos.length) row.images = photos
    if (unit.status) row.status = unit.status
    if (unit.size) row.size = unit.size
    if (row.status === 'leased' && unit.tenant) row.tenant = unit.tenant
    // A sold unit keeps the name on file: the public site does not show it.
    else if (row.status === 'available' || row.status === 'coming-soon') row.tenant = ''
    from.forEach((r) => used.add(norm(r.label)))
  }
  const listed = new Set(list.map((unit) => norm(unit.label)))
  return next.filter((row) => listed.has(norm(row.label)) || !used.has(norm(row.label))).sort(byLabel)
}

function lotRows(old, list) {
  const row = (status) => (text) => {
    const [lot, acres] = text.split(':')
    const before = old.find((r) => norm(r.lot) === norm(lot))
    const same = before && before.acres === Number(acres)
    return { ...before, lot, acres: Number(acres), landSf: same ? before.landSf : Math.round(Number(acres) * 43560), status }
  }
  return ['available', 'sold'].flatMap((status) => list[status].split(' ').map(row(status)))
}

/**
 * `planImages` is `{ [building number]: url }` for a building with no drawing yet.
 * `model` is a scripts/site-models tag file plus `{ url, fileSize, uploadedAt }`; leave it out to keep the current one.
 */
export function weeklyUpdate(property, model = null, planImages = null) {
  const { slug } = property
  let detail = { ...(property.detail ?? {}) }
  const weekly = WEEKLY[slug]
  if (weekly) {
    const plans = detail.floorPlans ?? {}
    const buildings = (plans.buildings ?? []).map((b) => ({ ...b }))
    for (const [number, list] of Object.entries(weekly)) {
      const name = `Building ${number}`
      let building = buildings.find((b) => norm(b.building) === norm(name))
      if (!building) {
        building = { building: name, number: Number(number), area: '', parking: '', planImage: '', unitList: [] }
        buildings.push(building)
      }
      building.unitList = updateUnits(building.unitList ?? [], list, GONE[slug]?.[number])
      for (const row of building.unitList) {
        const pin = PINS[slug]?.[number]?.[row.label]
        if (pin && row.x == null) [row.x, row.y] = pin
      }
      if (!building.planImage && planImages?.[number]) building.planImage = planImages[number]
      const count = building.unitList.reduce((sum, row) => sum + Math.max(1, parts(row.label).length), 0)
      building.units = UNIT_COUNT[slug]?.[number] ?? count
      building.available = building.unitList.filter((row) => row.status === 'available').reduce((sum, row) => sum + Math.max(1, parts(row.label).length), 0)
    }
    buildings.sort((a, b) => Number(a.number ?? 0) - Number(b.number ?? 0) || String(a.building).localeCompare(String(b.building), undefined, { numeric: true }))
    detail.floorPlans = { ...plans, buildings }
  }
  if (slug === 'spur-plaza' && !detail.floorPlans.intro) {
    detail.floorPlans.intro = {
      heading: 'Spur Plaza floor plans',
      body: 'Retail, restaurant and office units in Buildings 1, 2, 4 and 6 on Highway 183. Select a building, then a unit to see its size.',
    }
  }
  if (LOTS[slug]) detail.lots = { ...detail.lots, rows: lotRows(detail.lots?.rows ?? [], LOTS[slug]) }
  if (KICKER[slug]) detail.kicker = KICKER[slug]
  if (slug === 'rio-ranch-commercial-lots') {
    const open = detail.lots.rows.filter((row) => row.status === 'available').map((row) => row.acres)
    const text = JSON.stringify(detail).replaceAll('1.27 to 7.39', `${Math.min(...open)} to 7.39`).replaceAll('1.27–7.39', `${Math.min(...open)}–7.39`)
    detail = JSON.parse(text)
    detail.specs = detail.specs?.map((s) => (s === '6 commercial lots' ? `${open.length} commercial lots` : s))
  }
  if (slug === 'rio-ranch-1-acre-lots') detail = JSON.parse(JSON.stringify(detail).replaceAll('Commercial land from 1.27 to 7.39', 'Commercial land from 1.11 to 7.39'))
  if (model) {
    const { meshNames, unitBindings, buildingBindings, roads, roadBindings, triangles, url, fileSize, uploadedAt, poster } = model
    const notes = new Map((detail.siteModel?.roads ?? []).map((r) => [norm(r.name), r.trafficNote]))
    detail.siteModel = {
      ...detail.siteModel,
      orientation: NORTH[slug] ?? null,
      // A still of this model. The last one was of something else, or missing.
      poster: poster ?? detail.siteModel?.poster ?? '',
      url, fileSize, uploadedAt, triangles, meshNames, unitBindings, buildingBindings, roadBindings,
      roads: roads.map((r) => ({ ...r, trafficNote: notes.get(norm(r.name)) || r.trafficNote || '' })),
    }
    delete detail.siteModel.lotColor
  }
  const next = withCountedTotals({ ...property, detail })
  return {
    address: ADDRESS[slug] ?? property.address,
    buildings: next.buildings,
    sold: next.sold,
    available: next.available,
    detail,
  }
}

export const WEEKLY_SLUGS = [...new Set([...Object.keys(WEEKLY), ...Object.keys(LOTS), ...Object.keys(ADDRESS)])]
