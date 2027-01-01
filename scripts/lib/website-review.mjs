// The saved text and links that change with the client's website review of
// 30 Dec 2026, stages 1 to 3 and 5. Pure, so a test and a local preview can use it.

import { CHECKLIST, applyBusinesses } from './units-checklist.mjs'

/** "Building area 12,543 sq ft." → "… 12,543 SF."; "Sq ft of retail" → "SF of retail". "square footage" in a sentence is left. */
export const toSF = (text) => text.replace(/\b[Ss][Qq]\.?\s?[Ff][Tt]\b(\.(?=\s+[a-z]))?/g, 'SF')

// The tenant buttons of Centro Plaza 101 to 106 opened this unrelated company's site.
const WRONG_LINK = /^https?:\/\/(www\.)?velvomedia\.com\/?$/i

// Those same units were labelled "IT office". Kalyan's correction, 30 and 31 Dec 2026.
const TYPES = { 101: 'Restaurant', 102: 'Meat shop', 103: 'Restaurant', '104+105+106': 'Restaurant' }

/** The units whose business name or logo the review changed. What they became is in units-checklist.json. */
export const RENAMED = {
  'centro-plaza': ['205', '301', '303', '405', '605', '701 to 706', '803', '903', '905', '1003', '1004', '1005', '1006', '1007', '1008', '1009'],
  'reagan-crossing': ['100', '206', '302', '307', '308', '309', '310', '408', '508', '519', '801', '802'],
  'pow-leander': ['101+112', '325', '485+495'],
}
/** The names of the logo files those units need. */
export const RENAMED_LOGOS = Object.entries(RENAMED).flatMap(([slug, labels]) =>
  Object.values(CHECKLIST[slug]).flat().filter((row) => labels.includes(row.label)).map((row) => row.logo),
)

// Centro Plaza Building 7's two runs of offices, listed one by one (stage 5). The
// sizes are the client's units sheet's own; they add up to the runs' 8,852 and 8,236 SF.
const RUNS = {
  '707 to 714': { 707: '1,042', 708: '1,042', 709: '1,171', 710: '1,171', 711: '1,171', 712: '1,171', 713: '1,042', 714: '1,042' },
  '715 to 720': { 715: '1,057', 716: '1,057', 717: '1,059', 718: '1,059', 719: '2,037', 720: '1,967' },
}

/** Each run becomes its units, each with its own photographs and its own shape in the 3D model. */
function splitRuns(property, changes) {
  if (property.slug !== 'centro-plaza') return property
  const detail = structuredClone(property.detail)
  for (const building of detail?.floorPlans?.buildings ?? []) {
    if (building.building !== 'Building 7') continue
    const unitList = (building.unitList ?? []).flatMap((unit) => {
      const sizes = RUNS[unit.label]
      if (!sizes) return [unit]
      changes.push([`unit ${unit.label}`, 'one listing', `${Object.keys(sizes).length} units, each with its own size and photos`])
      return Object.entries(sizes).map(([label, size]) => ({
        ...unit,
        label,
        size,
        images: (unit.images ?? []).filter((url) => String(url).includes(`/units/cen-${label}/`)),
      }))
    })
    if (unitList.length === building.unitList?.length) continue
    building.unitList = unitList
    building.units = unitList.length
    building.available = unitList.filter((unit) => unit.status === 'available').length
  }
  // The shapes are named for the run and then the unit: "B7-707_to_714-709".
  for (const [mesh, binding] of Object.entries(detail?.siteModel?.unitBindings ?? {})) {
    const own = mesh.match(/-(\d+)$/)?.[1]
    if (RUNS[binding?.unitLabel]?.[own]) detail.siteModel.unitBindings[mesh] = { ...binding, unitLabel: own }
  }
  return { ...property, detail }
}

function relabel(property, changes) {
  if (property.slug !== 'centro-plaza') return property.detail
  const detail = structuredClone(property.detail)
  for (const { unitList = [] } of detail?.floorPlans?.buildings ?? [])
    for (const unit of unitList) {
      if (!TYPES[unit.label] || unit.tenantCategory !== 'IT office') continue
      changes.push([`unit ${unit.label} business type`, unit.tenantCategory, TYPES[unit.label]])
      unit.tenantCategory = TYPES[unit.label]
    }
  return detail
}

/**
 * `{ next, changes }` for one property record: `next` is a copy, `changes` lists each edit as `[path, was, now]`.
 * `logos` maps a logo file's name to its URL; without it the names and logos are left as they are.
 */
export function reviewProperty(record, logos = null) {
  const named = logos && RENAMED[record.slug] ? applyBusinesses(record, RENAMED[record.slug], logos) : { next: record, changes: [] }
  const changes = [...named.changes]
  const property = splitRuns(named.next, changes)
  const walk = (value, path) => {
    if (Array.isArray(value)) return value.map((item, i) => walk(item, `${path}[${i}]`))
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item, path ? `${path}.${key}` : key)]))
    }
    if (typeof value !== 'string') return value
    const now = /\.tenantUrl$/.test(path) && WRONG_LINK.test(value.trim()) ? '' : /^https?:|^\//.test(value) ? value : toSF(value)
    if (now !== value) changes.push([path, value, now])
    return now
  }
  return { next: { ...property, detail: walk(relabel(property, changes), 'detail') }, changes }
}

/** The saved home page card named "Invest". `{ next, changes }` for the `services_home` section. */
export function reviewServices(section) {
  const changes = []
  const items = (section?.items ?? []).map((item, i) => {
    if (item?.title?.trim() !== 'Invest') return item
    changes.push([`services_home.items[${i}].title`, item.title, 'CAP/Invest'])
    return { ...item, title: 'CAP/Invest' }
  })
  return { next: { ...section, items }, changes }
}
