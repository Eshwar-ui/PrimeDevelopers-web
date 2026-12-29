// Which gallery photographs are of which unit. See scripts/attach-gallery-photos.mjs.

/** Bits of 256 that may differ. Two exports of one picture differ by up to 27, two pictures by 72 or more. */
export const SAME_PICTURE = 40

/** The unit numbers a gallery photograph names, or none. */
export function namedUnits(src, alt = '') {
  // "cen-104-105-1-6-sangam": only the three- and four-figure parts are units.
  const folder = src.match(/\/drive\/units\/[a-z]+-([^/]+)\//)?.[1]
  if (folder) return folder.split('-').filter((part) => /^\d{3,4}[a-z]?$/i.test(part)).map((part) => part.toUpperCase())
  const suites = alt.match(/\bsuite ([\dA-Z, ]+) storefront/)?.[1]
  return suites ? suites.split(',').map((part) => part.trim().toUpperCase()) : []
}

/** Map of unit record to the gallery photographs that name it. */
export function photoUnits(property) {
  const alts = new Map((property.detail.imageAlts ?? []).map(({ src, alt }) => [src, alt]))
  const found = new Map()
  const units = property.detail.floorPlans.buildings.flatMap((building) => building.unitList ?? [])
  for (const src of property.gallery ?? []) {
    const names = namedUnits(src, alts.get(src))
    for (const unit of units) {
      if (!String(unit.label).split('+').some((part) => names.includes(part.trim().toUpperCase()))) continue
      found.set(unit, [...(found.get(unit) ?? []), src])
    }
  }
  return found
}
