import { useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useGSAP } from '@gsap/react'
import { useProperties, useSection } from '../context/ContentContext'
import { sized } from '../lib/images'
import { capStatus, formatSf, unitLine, withUnitStatus } from '../lib/capListings'
import { CAP_LISTINGS_DEFAULTS } from '../data/capListings'
import { calculatorSettings, canRunNumbers } from '../lib/capCalculator'
import ArrowRight from './ArrowRight'
import { dealCards } from '../lib/reveal'

/**
 * The `cap_listings` section, merged over the shipped set.
 *
 * Merged here rather than through ContentContext's DEFAULTS so seventeen
 * listings' worth of figures never ride along in the main bundle — every page
 * that shows them is lazy, and this module is only reached through them.
 */
export function useCapListingsSection() {
  const stored = useSection('cap_listings')
  // Stable identity across renders — `useSection` returns a new object each
  // call, and anything keyed on this section would otherwise recompute (or,
  // with an effect, loop) every render.
  const key = JSON.stringify(stored)
  return useMemo(() => ({ ...CAP_LISTINGS_DEFAULTS, ...stored }), [key]) // eslint-disable-line react-hooks/exhaustive-deps
}

/** Published listings in the order the admin set, each closed once its unit is sold. Sold ones come last. */
export function useCapListings() {
  const section = useCapListingsSection()
  const properties = useProperties()
  return useMemo(
    () =>
      (section.items ?? [])
        .filter((l) => l?.published !== false && l?.slug)
        .map((l) => withUnitStatus(l, properties))
        .sort((a, b) => (a.status === 'sold') - (b.status === 'sold')),
    [section, properties],
  )
}

const BADGE_TONES = {
  available: 'bg-[var(--color-status-available)] text-void',
  ember: 'bg-ember text-void',
  sold: 'bg-[var(--color-status-leased)] text-void',
}

/** Just listed / Under contract / Sold — the corner ribbon on the client's sheets, as a pill. */
export function CapStatusBadge({ status, className = '' }) {
  const s = capStatus(status)
  return (
    <span
      className={`inline-flex items-center rounded-full px-3 py-1.5 font-body text-[12px] font-bold uppercase tracking-[0.08em] ${BADGE_TONES[s.tone]} ${className}`}
    >
      {s.label}
    </span>
  )
}

/**
 * A tenant mark on a white panel. Several of these logos are dark artwork on a
 * transparent ground (Seven Oaks, Harvest Depot) and vanish on the dark theme;
 * the white panel is what the partner wall does for the same reason.
 */
export function TenantLogo({ src, alt, className = '' }) {
  if (!src) return null
  return (
    <span className={`flex items-center justify-center rounded-xl bg-white p-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.5)] ${className}`}>
      <img src={sized(src, 'logo')} alt={alt} loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
    </span>
  )
}

/**
 * The card: photograph, who, where, which unit, how big. The figures — price,
 * cap rate, term — are on the listing page; a grid of seventeen cards each
 * carrying six numbers stops being browsable.
 */
export function CapListingCard({ listing }) {
  const sf = formatSf(listing.sf)
  const unit = unitLine(listing.units)
  const section = useCapListingsSection()
  const runnable = useMemo(() => canRunNumbers(listing, calculatorSettings(section.calculator)), [listing, section])

  // An article with the deal link stretched over it, rather than one big
  // <Link>: the card also carries "Run the numbers", and a link cannot sit
  // inside another link.
  return (
    <article
      className="group relative flex flex-col overflow-hidden rounded-panel border border-line bg-surface transition-[border-color,box-shadow] duration-500 ease-brand hover:border-ember/60 hover:shadow-[0_36px_80px_-52px_rgba(0,0,0,0.85)]"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-surface-alt">
        {listing.photo && (
          <img
            src={sized(listing.photo, 'card')}
            alt={`${listing.tenant} — ${listing.address}`}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.04]"
          />
        )}
        <CapStatusBadge status={listing.status} className="absolute left-4 top-4" />
        <TenantLogo src={listing.logo} alt={`${listing.tenant} logo`} className="absolute bottom-4 left-4 h-14 w-28" />
      </div>

      <div className="flex flex-1 flex-col p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-lg font-bold leading-tight text-content">
            <Link
              to={`/cap-properties/${listing.slug}`}
              className="outline-none after:absolute after:inset-0 after:rounded-panel focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-accent"
            >
              {listing.tenant}
            </Link>
          </h3>
          <ArrowRight className="mt-1 size-4 shrink-0 text-content/40 transition-[color,transform,translate,scale,rotate] duration-300 ease-brand group-hover:translate-x-1 group-hover:text-ember" />
        </div>
        {listing.address && (
          <p className="mt-2 flex items-start gap-1.5 font-body text-[13px] leading-snug text-content/60">
            <svg viewBox="0 0 24 24" aria-hidden className="mt-0.5 size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            {listing.address}
          </p>
        )}
        {(unit || sf) && (
          <dl className="mt-auto flex flex-wrap gap-2 pt-5">
            {unit && (
              <div className="rounded-full border border-line px-3 py-1.5 font-body text-[13px] font-semibold text-content">
                <dt className="sr-only">Unit</dt>
                <dd>{unit}</dd>
              </div>
            )}
            {sf && (
              <div className="rounded-full border border-line px-3 py-1.5 font-body text-[13px] font-semibold tabular-nums text-content">
                <dt className="sr-only">Total area</dt>
                <dd>{sf}</dd>
              </div>
            )}
          </dl>
        )}
        {runnable && (
          <Link
            to={`/enterprise/invest?deal=${encodeURIComponent(listing.slug)}#calculator`}
            className={`relative z-10 ${unit || sf ? 'mt-4' : 'mt-auto pt-5'} inline-flex min-h-11 items-center gap-2 self-start font-body text-[13px] font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
          >
            Run the numbers
            <span aria-hidden>→</span>
            <span className="sr-only"> for {listing.tenant}</span>
          </Link>
        )}
      </div>
    </article>
  )
}

export function CapListingGrid({ items, limit, emptyState = null, className = '' }) {
  const shown = limit ? items.slice(0, limit) : items
  const gridRef = useRef(null)

  /* The cards deal in one after the other rather than arriving as a block.

     A slower step and a longer travel than the partner wall's, because these
     are read rather than scanned: each card carries a photograph, a tenant, an
     address and two figures, and a sweep tight enough to suit a grid of logos
     reads as a flicker across a grid of cards. the batching keeps the wave
     either way, so the seventeen-listing page does not spend two seconds
     dealing after the last card is already on screen.

     On the grid rather than on the card, so all four callers get it from one
     place — this is the cap grid on the listings index, on a listing’s "more
     like this", on the invest page and on the properties teaser. A reveal
     written into the card would have been four sequences with no way to agree
     on an order.

     Depends on what is actually shown: these pages filter and slice, so the
     children change without the component remounting. `revertOnUpdate` reverts
     the previous tween before building the next, rather than leaving two
     tweens fighting over one card. */
  useGSAP(
    () => {
      // The homepage's card entrance (lib/reveal `dealCards`), row by row.
      const deal = dealCards(gridRef.current?.children)
      return () => deal?.kill()
    },
    { scope: gridRef, dependencies: [shown.length], revertOnUpdate: true }
  )

  if (shown.length === 0) return emptyState
  return (
    <div ref={gridRef} className={`grid gap-6 sm:grid-cols-2 lg:grid-cols-3 ${className}`}>
      {shown.map((listing) => (
        <CapListingCard key={listing.id ?? listing.slug} listing={listing} />
      ))}
    </div>
  )
}
