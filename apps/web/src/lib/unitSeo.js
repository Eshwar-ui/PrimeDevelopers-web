// What a unit page says about itself in <head>, and which unit pages go in the
// sitemap. The page (pages/UnitPage.jsx), the prerenderer and the sitemap
// generator (both in scripts/) all read it, so they cannot disagree.
//
// Until 29 Dec 2026 unit pages set a title and nothing else. The rest of the head
// was the home page's, canonical included, which told Google that every unit was
// a second copy of the home page.
//
// Free of React and import.meta, so plain node can load it.
import { brandedTitle, propertyHead } from './seo.js'
import { unitTitle } from './unitPage.js'
import { formatArea, getUnitImages, labelSlug, listUnits, unitPath } from './units.js'

const text = (value) => String(value ?? '').trim()

export function unitHead(property, building, unit) {
  const base = propertyHead(property)
  if (!base || !labelSlug(building?.building) || !labelSlug(unit?.label)) return undefined
  const name = text(property.name)
  const where = [name, text(property.address)].filter(Boolean).join(', ')
  const title = unitTitle(unit.label)
  const area = formatArea(unit.size)
  const photo = getUnitImages(unit)[0]

  return {
    path: unitPath(property.slug, building.building, unit.label),
    title: brandedTitle(`${title}, ${text(building.building)} at ${name}`),
    // No status here. This text is baked in at deploy, and a unit can sell the day
    // after: the page itself always shows the current one.
    description: `${title} in ${text(building.building)} at ${where}${area ? `: ${area}` : ''}. See photos, the unit on the plan, its current status and how to enquire.`,
    image: photo || base.image,
    imageSized: photo ? false : base.imageSized,
    imageAlt: photo ? `${title} at ${name}` : base.imageAlt,
    // A property that asks to stay out of the index takes its units with it.
    robots: base.robots,
    extraMeta: base.extraMeta,
  }
}

/** One head per unit address. Two units sharing an address open the first, as the page does. */
export function unitHeads(property) {
  const heads = new Map()
  for (const { building, unit } of listUnits(property)) {
    const head = unitHead(property, building, unit)
    if (head && !heads.has(head.path)) heads.set(head.path, { head, unit })
  }
  return [...heads.values()]
}

// Units someone can still take.
const OPEN = new Set(['available', 'for-sale-with-tenant'])

/**
 * The unit pages worth sending Google to: still on offer, with a photograph of
 * their own. A sold unit, or a page that says little more than its number, would
 * only make the listings look thin.
 */
export const sitemapUnitPaths = (property) =>
  unitHeads(property)
    .filter(({ head, unit }) => !head.robots && OPEN.has(unit.status) && getUnitImages(unit).length > 0)
    .map(({ head }) => head.path)
