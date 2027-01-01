import { CAP_TAG, isCapUnit, tagChip, unitExtraTags, unitTag } from '../lib/unitStatus'
import { sized } from '../lib/images'

/** What a unit is on offer as ("For Sale and For Lease", "Sold"), as a solid block of its status's colour. */
export function UnitTag({ unit, className = '' }) {
  const tag = unitTag(unit)
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-center font-body text-[11px] font-bold leading-tight ${tag.chip} ${className}`}>
      {tag.label}
    </span>
  )
}

/** The star that marks a CAP deal, here and on the Properties page's tab. */
export const CapStar = ({ className = 'size-3' }) => (
  <svg aria-hidden viewBox="0 0 24 24" fill="currentColor" className={`shrink-0 ${className}`}>
    <path d="m12 2 3.1 6.4 7 .9-5.1 4.9 1.3 7L12 17.8l-6.3 3.4 1.3-7L1.9 9.3l7-.9z" />
  </svg>
)

/** CAP on its own, for a place with no room for the other tags: a photograph, a plan, a table row. */
export function CapTag({ unit, className = '' }) {
  if (unit && !isCapUnit(unit)) return null
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-body text-[11px] font-bold leading-tight ${tagChip(CAP_TAG)} ${className}`}>
      <CapStar />
      {CAP_TAG}
    </span>
  )
}

/** The other tags: CAP, Retail, Restaurant, Medical… each a solid block of its own colour. `large` on a unit's own page. */
export function UnitExtraTags({ unit, className = '', large = false }) {
  const tags = unitExtraTags(unit)
  if (!tags.length) return null
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label="Tags">
      {tags.map((tag) => (
        <li
          key={tag}
          className={`inline-flex items-center gap-1 rounded-full font-body font-bold leading-tight ${
            large ? 'px-3 py-1 text-[12px] md:px-4 md:py-2 md:text-[13px]' : 'px-2.5 py-1 text-[11px]'
          } ${tagChip(tag)}`}
        >
          {tag === CAP_TAG && <CapStar />}
          {tag}
        </li>
      ))}
    </ul>
  )
}

/** The panel a tenant's mark sits on: white, as most logos are dark artwork, or dark for the few that are pale. */
export const logoGround = (unit) => (unit?.logoDark === true ? 'bg-[#1d2a33]' : 'bg-white')

/** The mark itself. Decorative: the tenant's name is always written beside it. */
export function TenantMark({ unit, size = 160, className = '' }) {
  if (!unit?.logo) return null
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-md ${logoGround(unit)} ${className}`}>
      <img src={sized(unit.logo, size)} alt="" loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
    </span>
  )
}
