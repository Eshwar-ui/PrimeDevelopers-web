import PropertyPlaceholder from './PropertyPlaceholder'
import { useMemo, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useGSAP } from '@gsap/react'
import { useProperties, useSection } from '../context/ContentContext'
import { sized, srcSetFor } from '../lib/images'
import { capStatus, formatSf, unitLine, withUnitMedia, withUnitStatus } from '../lib/capListings'
import { CAP_LISTINGS_DEFAULTS } from '../data/capListings'
import { calculatorSettings, canRunNumbers } from '../lib/capCalculator'
import ArrowRight from './ArrowRight'
import { dealCards } from '../lib/reveal'
import { usePhoneLimit } from '../hooks/usePhoneLimit'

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
        .map((l) => withUnitMedia(withUnitStatus(l, properties), properties))
        .sort((a, b) => (a.status === 'sold') - (b.status === 'sold')),
    [section, properties],
  )
}

const BADGE_TONES = {
  cap: 'bg-[var(--color-status-cap)] text-void',
  ember: 'bg-ember text-void',
  sold: 'bg-[var(--color-status-sold)] text-void',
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
export function TenantLogo({ src, alt, dark = false, className = '' }) {
  if (!src) return null
  return (
    <span className={`flex items-center justify-center rounded-xl ${dark ? 'bg-[#1d2a33]' : 'bg-white'} p-2 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.5)] ${className}`}>
      <img src={sized(src, 'logo')} alt={alt} loading="lazy" decoding="async" className="max-h-full max-w-full object-contain" />
    </span>
  )
}

/**
 * The card: photograph, who, where, which unit, how big. The figures — price,
 * cap rate, term — are on the listing page; a grid of seventeen cards each
 * carrying six numbers stops being browsable.
 */
export function CapListingCard({ listing, className = '' }) {
  const sf = formatSf(listing.sf)
  const unit = unitLine(listing.units)
  const section = useCapListingsSection()
  const runnable = useMemo(() => canRunNumbers(listing, calculatorSettings(section.calculator)), [listing, section])

  // An article with the deal link stretched over it, rather than one big
  // <Link>: the card also carries "Run the numbers", and a link cannot sit
  // inside another link.
  return (
    <article
      // On a phone the card turns on its side, photograph left and facts right:
      // seventeen full-width cards were nine screens of scrolling.
      className={`group relative flex overflow-hidden rounded-panel border border-line bg-surface md:flex-col transition-[border-color,box-shadow] duration-500 ease-brand hover:border-ember/60 hover:shadow-[0_36px_80px_-52px_rgba(0,0,0,0.85)] ${className}`}
    >
      <div className="relative w-[36%] shrink-0 overflow-hidden bg-surface-alt md:aspect-[4/3] md:w-auto">
        {!listing.photo && <PropertyPlaceholder label="Photos coming soon" />}
        {listing.photo && (
          <img
            src={sized(listing.photo, 'card')}
            srcSet={srcSetFor(listing.photo, 'card')}
            sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 40vw"
            alt={`${listing.tenant} — ${listing.address}`}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.04]"
          />
        )}
        <CapStatusBadge status={listing.status} className="absolute left-2 top-2 max-md:px-2 max-md:py-1 max-md:text-[9px] md:left-4 md:top-4" />
        <TenantLogo src={listing.logo} dark={listing.logoDark} alt={`${listing.tenant} logo`} className="absolute bottom-2 left-2 h-9 w-[4.5rem] max-md:rounded-lg max-md:p-1.5 md:bottom-4 md:left-4 md:h-14 md:w-28" />
      </div>

      <div className="flex min-w-0 flex-1 flex-col px-3.5 py-3 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <h3 className="font-display text-[16px] md:text-lg font-bold leading-tight text-content">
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
          <p className="mt-1 flex items-start gap-1.5 font-body text-[13px] leading-snug text-content/60 md:mt-2">
            <svg viewBox="0 0 24 24" aria-hidden className="mt-0.5 size-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" />
              <circle cx="12" cy="10" r="2.5" />
            </svg>
            {listing.address}
          </p>
        )}
        {(unit || sf) && (
          <dl className="mt-auto flex flex-wrap gap-1.5 pt-2 md:gap-2 md:pt-5">
            {unit && (
              <div className="rounded-full border border-line px-2.5 py-0.5 font-body text-[12px] font-semibold text-content md:px-3 md:py-1.5 md:text-[13px]">
                <dt className="sr-only">Unit</dt>
                <dd>{unit}</dd>
              </div>
            )}
            {sf && (
              <div className="rounded-full border border-line px-2.5 py-0.5 font-body text-[12px] font-semibold tabular-nums text-content md:px-3 md:py-1.5 md:text-[13px]">
                <dt className="sr-only">Total area</dt>
                <dd>{sf}</dd>
              </div>
            )}
          </dl>
        )}
        {runnable && (
          <Link
            to={`/enterprise/invest?deal=${encodeURIComponent(listing.slug)}#calculator`}
            className={`relative z-10 ${unit || sf ? 'max-md:-mb-2 md:mt-4' : 'mt-auto max-md:-mb-2 md:pt-5'} inline-flex min-h-11 items-center gap-2 self-start font-body text-[13px] font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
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

export function CapListingGrid({ items, limit, phoneLimit = 6, phoneMore = true, emptyState = null, className = '' }) {
  const shown = limit ? items.slice(0, limit) : items
  const gridRef = useRef(null)
  const list = usePhoneLimit(shown.length, phoneLimit, 'listings')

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
    <>
      <div ref={gridRef} className={`grid gap-2.5 md:grid-cols-2 md:gap-6 lg:grid-cols-3 ${className}`}>
        {shown.map((listing, i) => (
          <CapListingCard key={listing.id ?? listing.slug} listing={listing} className={list.item(i)} />
        ))}
      </div>
      {phoneMore && list.button}
    </>
  )
}
