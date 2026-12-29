import { unitExtraTags, unitTag } from '../lib/unitStatus'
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

/** The smaller tags: Retail, Restaurant, Medical… "CAP" is set in the CAP colour, because it is the one investors look for. */
export function UnitExtraTags({ unit, className = '', inverse = false }) {
  const tags = unitExtraTags(unit)
  if (!tags.length) return null
  return (
    <ul className={`flex flex-wrap gap-1.5 ${className}`} aria-label="Tags">
      {tags.map((tag) => (
        <li
          key={tag}
          className={`rounded-full border px-2 py-0.5 font-body text-[11px] font-semibold leading-snug ${
            tag === 'CAP'
              ? 'border-transparent bg-[var(--color-status-cap)] text-void'
              : inverse
                ? 'border-white/35 text-white/90'
                : 'border-content/20 text-content/75'
          }`}
        >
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
