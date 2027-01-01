import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { flushSync } from 'react-dom'
import { motion, AnimatePresence, useReducedMotion, useInView } from 'motion/react'
import { useSection, useListings, useProperties, usePropertiesLoaded, useCategories } from '../context/ContentContext'
import { storedName } from '../lib/phases'
import DataPending from '../components/DataPending'
import { renderEmphasis } from '../lib/emphasis'
import { sized, srcSetFor } from '../lib/images'
import { lenis } from '../hooks/useSmoothScroll'
import MaskedHeading from '../components/MaskedHeading'
import { rise, stagger, inViewOnce, cardRise } from '../lib/motion'
import { useMotionTilt } from '../hooks/useMotionTilt'
import PrimePill from '../components/PrimePill'
import PropertiesHero from '../components/PropertiesHero'
import ArrowRight from '../components/ArrowRight'
import UnitCard from '../components/UnitCard'
import CollectionFilters from '../components/CollectionFilters'
import { collectUnits } from '../lib/units'
import { SIZE_TIERS } from '../lib/unitTiers'
import { isCapUnit } from '../lib/unitStatus'
import { CapTag } from '../components/UnitTags'
import { useRemembered } from '../hooks/useRemembered'
import { phaseOf } from '../lib/phases'
import {
  EMPTY_FILTERS,
  activeCount as countActive,
  capFields,
  countBy,
  filterCaps,
  filterProperties,
  filterUnits,
  propertyFields,
  readFilters,
  tenantText,
  searchRows,
  sortProperties,
  sortUnits,
  statusOptions,
  unitFields,
  writeFilters,
} from '../lib/collectionSearch'
import { useCapListings, CapListingGrid } from '../components/CapListings'
// import Marquee from '../components/Marquee'
import Services from '../components/Services'
import { coverImage } from '../lib/covers'
import PropertyPlaceholder from '../components/PropertyPlaceholder'

// The three figures under each card name. The design writes them as free text —
// "2.5 Acres", "Ready", "12 retail slots" — which the integer columns on the
// property record can't express, so a listing may carry its own set under
// `detail.specs`. Falling back to the columns rather than rendering an empty
// row means the grid reads correctly today, before any listing has been given
// specs of its own.
//
// The columns are misnamed, and the card used to repeat the misnomer: the one
// called `buildings` counts units, and `sold` is every unit no longer
// available — leased ones too. So "54 buildings · 47 sold" now reads
// "54 units · 47 reserved", the word the property page's own hero uses for the
// same figure ("Reserved", "Fully reserved").
const plural = (n, one, many) => `${n} ${Number(n) === 1 ? one : many}`
// "18 homesites" typed on a card goes stale with the next sale or phase; on land
// the number is the lots themselves.
const countedSpec = (p, spec) =>
  p.detail?.lots?.rows?.length ? spec.replace(/^\d+(?= (homesites?|commercial lots?|lots?)$)/i, String(p.buildings)) : spec
const specsFor = (p) => {
  const custom = p.detail?.specs
  if (Array.isArray(custom) && custom.length) return custom.slice(0, 3).map((spec) => countedSpec(p, String(spec)))
  return [plural(p.buildings, 'unit', 'units'), `${p.sold} reserved`, `${p.available} available`]
}

/**
 * Photographs listed under more than one property. A picture that belongs to
 * several listings belongs to none of them — today that is the site's own hero
 * renders, filled into every gallery that had nothing yet — and a card that
 * cycled through them put the same building on three different properties at
 * once. Those are left out of the cycle; a listing's cover is still shown.
 */
function sharedImages(properties) {
  const seen = new Map()
  for (const property of properties) {
    for (const src of new Set([property.image, ...(property.gallery ?? [])].filter(Boolean))) {
      seen.set(src, (seen.get(src) ?? 0) + 1)
    }
  }
  return new Set([...seen].filter(([, count]) => count > 1).map(([src]) => src))
}

// The ways the collection can be read. A development and the space inside
// it are different things to be shopping for: a buyer wants the plaza, a
// tenant wants the 1,200 sq ft next to the pharmacy. The page used to answer
// only the first question, which left every unit in the portfolio reachable
// solely by opening a property and scrolling to its plan.
const VIEWS = [
  { id: 'properties', label: 'Properties' },
  { id: 'units', label: 'Units' },
  { id: 'cap', label: 'CAP/Invest', star: true },
]
const VIEW_NAMES = { properties: ['property', 'properties'], units: ['unit', 'units'], cap: ['CAP deal', 'CAP deals'] }

// How many unit cards a click adds. The whole portfolio is several hundred
// units — rendering them all would put a few hundred photographs on one page —
// and three rows of four is a screenful on a desktop, which is the point at
// which someone decides whether to keep going.
const UNIT_PAGE = 12

const IMAGE_INTERVAL = 4200
// How far each column's first change lags the one to its left, so a row of
// three never flips in unison — a grid changing all at once reads as the page
// reloading, not as a set of listings each showing itself off.
const IMAGE_STAGGER = 1400

/**
 * A block the reader scrolls to, revealed in the site's shared vocabulary —
 * `stagger` over `rise`, held until the block is properly in frame.
 *
 * Driven by `useInView` into an `animate` variant label rather than by the
 * `whileInView` prop, and that is not a stylistic preference. `whileInView`
 * animates the element it sits on perfectly well — the property cards below use
 * it — but it does **not** put the subtree into a variant state, so `variants`
 * on the children resolves against nothing and framer never writes a style for
 * them at all. The symptom is silent: the markup looks right, the parent gets
 * its props, and the children simply render at their resting position, so the
 * stagger appears to work while doing nothing. Resolving the label into
 * `animate` is what the hero above already does, and it propagates.
 *
 * The reduced-motion gate is explicit because framer honours `variants` exactly
 * as authored; with the props dropped the children have no parent state to
 * follow and no `animate` of their own, so they render where they belong
 * (DESIGN.md §5).
 */
function RevealGroup({ className, children }) {
  const ref = useRef(null)
  const reduced = useReducedMotion()
  const inView = useInView(ref, inViewOnce)

  return (
    <motion.div
      ref={ref}
      className={className}
      variants={reduced ? undefined : stagger}
      initial={reduced ? undefined : 'hidden'}
      animate={reduced ? undefined : inView ? 'show' : 'hidden'}
    >
      {children}
    </motion.div>
  )
}

/**
 * One unit card's entrance. The property cards carry their own reveal; the
 * unit card is shared with the homepage, which staggers its four with GSAP, so
 * the lift lives out here rather than inside the card where the two pages
 * would have to agree on it.
 *
 * `whileInView` for the same reason the property card uses it: twelve cards
 * animating on mount means the twelfth finishes two screens below the fold and
 * is simply *there* when the reader arrives. `h-full` so the card still fills
 * its grid track through the wrapper.
 */
function UnitReveal({ children }) {
  const reduced = useReducedMotion()
  if (reduced) return <div className="h-full">{children}</div>

  return (
    <motion.div
      className="h-full"
      // The homepage's card entrance (lib/motion `cardRise`).
      initial={cardRise.hidden}
      whileInView={cardRise.show}
      viewport={inViewOnce}
    >
      {children}
    </motion.div>
  )
}

/**
 * What the grid becomes when nothing survives the controls.
 *
 * It does three things a bare sentence can't. It repeats what was actually
 * typed, so a mis-keyed search is visible rather than mysterious. It checks
 * the *other* half of the collection and offers it, because "centro" finding
 * no properties while matching twenty-two units is the single most likely way
 * to land here — the reader asked a good question in the wrong tab. And it
 * clears, which is the only other way out.
 */
function NoResults({ view, filters, counts, onView, onClear }) {
  const query = filters.q.trim()
  const others = Object.keys(counts).filter((id) => id !== view && counts[id] > 0)

  return (
    <div className="mt-6 rounded-panel border border-[var(--color-line)] bg-surface px-6 py-8 text-center md:py-14">
      <p className="font-display text-[1.35rem] font-bold leading-tight text-content">
        {query ? (
          <>
            Nothing in the collection matches <span className="text-accent">“{query}”</span>
          </>
        ) : (
          'Nothing matches those filters'
        )}
      </p>
      <p className="mx-auto mt-3 max-w-[44ch] font-body text-[15px] leading-relaxed text-content/65">
        {query
          ? 'Try a tenant, a town, a unit number or a size — or widen the filters beside the search.'
          : 'The filters above have narrowed this to nothing. Widen one, or clear them and start again.'}
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        {others.map((other) => (
          <button
            key={other}
            type="button"
            onClick={() => onView(other)}
            className="inline-flex min-h-12 items-center gap-2.5 rounded-full bg-accent px-7 font-body text-[14px] font-semibold uppercase tracking-[0.1em] text-white transition-opacity duration-300 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent dark:text-void"
          >
            {counts[other]} matching {VIEW_NAMES[other][counts[other] === 1 ? 0 : 1]}
            <ArrowRight className="size-4" />
          </button>
        ))}
        <button
          type="button"
          onClick={onClear}
          className="inline-flex min-h-12 items-center rounded-full border border-[var(--color-line)] px-7 font-body text-[14px] font-semibold uppercase tracking-[0.1em] text-content/75 transition-colors duration-300 hover:border-accent/60 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
        >
          Clear filters
        </button>
      </div>
    </div>
  )
}

function Card({ p, index, shared, cap, onOpen }) {
  const reduced = useReducedMotion()
  const ref = useRef(null)
  // The homepage cards' perspective shift, through Motion's own rotate values
  // because Motion already owns this card's transform (hooks/useMotionTilt).
  const tilt = useMotionTilt()
  const inView = useInView(ref, { amount: 0.4 })
  // The cover first, then the property's own gallery — without anything it
  // shares with another listing (see `sharedImages`).
  const images = Array.from(
    new Set([coverImage(p, 'listingCard'), p.image, ...(p.gallery ?? []).filter((src) => !shared.has(src))].filter(Boolean)),
  ).slice(0, 6)
  const [active, setActive] = useState(0)
  // How far into the set this card has been. Photographs are mounted up to one
  // past it and then kept, so the next one has loaded before it is asked for
  // and the crossfade never shows a blank — without a grid of six cards pulling
  // thirty full-size images the moment the page opens.
  const [reached, setReached] = useState(0)
  const ticks = useRef(0)
  // A card with no picture at all has nothing to wait for, so it starts
  // settled — otherwise the well would shimmer forever on a listing that
  // simply has no image.
  const [imageLoaded, setImageLoaded] = useState(!images.length)
  const cycles = images.length > 1 && !reduced

  // Only while the card is on screen: off it, nobody is watching, and every
  // change would be a download spent on nothing.
  useEffect(() => {
    if (!cycles || !inView || !imageLoaded) return
    const delay = IMAGE_INTERVAL + (ticks.current === 0 ? (index % 3) * IMAGE_STAGGER : 0)
    const id = window.setTimeout(() => {
      ticks.current += 1
      const next = (active + 1) % images.length
      setActive(next)
      setReached((r) => Math.max(r, next))
    }, delay)
    return () => window.clearTimeout(id)
  }, [cycles, inView, imageLoaded, active, images.length, index])

  const reveal = reduced
    ? {}
    : {
        // The homepage's card entrance; its own transition rides inside
        // `show`, so the 0.55s below still governs layout and exit only.
        initial: cardRise.hidden,
        whileInView: cardRise.show,
        viewport: inViewOnce,
      }

  return (
    <motion.article
      ref={ref}
      layout
      {...reveal}
      style={tilt.style}
      {...tilt.handlers}
      // `whileInView`, not `animate`. On mount every card in the list animated
      // at once, so a card six rows down finished its entrance while it was
      // still two screens below the fold and was simply *there* when the reader
      // arrived. Tied to the viewport, each row now meets the reader.
      //
      // `exit` stays on the presence tree: filtering removes cards, and that is
      // a different event from scrolling to one.
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      role="link"
      tabIndex={0}
      aria-label={`Open ${p.name}`}
      // The homepage's card, exactly: `rounded-panel`, the accent hairline at
      // rest rather than on hover, and the same lift on approach. The hairline
      // is not decoration — these cards are `bg-surface` on a `bg-base` ground,
      // which in light mode is white on white, so without it a card has no edge
      // at all. Matching `duration-500 ease-brand` matters as much as the
      // colours do: the same card reacting at two different speeds on two pages
      // is what makes a site feel assembled rather than designed.
      //
      // On a phone it turns on its side: a thumbnail and the facts beside it.
      // As full-width cards, eight properties ran to four screens before the
      // first one could be compared with the last.
      className="group flex cursor-pointer overflow-hidden rounded-panel md:flex-col border border-accent/45 bg-surface transition-[border-color,box-shadow] duration-500 ease-brand hover:border-accent/75 hover:shadow-[0_36px_80px_-52px_rgba(0,0,0,0.85)] focus-visible:border-accent/75"
    >
      {/* `image-shimmer` on the well itself rather than as an overlay element:
          the picture is painted on top of it and simply covers it once it
          arrives, so nothing has to be unmounted and there is no frame where
          both are visible. It keeps running underneath — invisible, but also
          free, since a covered background is not composited. */}
      <div className={'relative w-[36%] shrink-0 overflow-hidden md:h-60 md:w-auto ' + (imageLoaded ? 'bg-surface-alt' : 'image-shimmer')}>
        {/* Stacked, and crossfaded by opacity alone. The one showing carries
            the view-transition name, and only that one: the name has to be
            unique on the page, and it is the photograph on screen that should
            grow into the property's hero when the card is opened. */}
        {images.length === 0 && <PropertyPlaceholder />}
        {images.slice(0, Math.min(images.length, reached + 2)).map((src, i) => {
          const shown = i === active
          return (
            <img
              key={src}
              src={sized(src, 'card')}
              srcSet={srcSetFor(src, 'card')}
              sizes="(min-width: 1024px) 33vw, (min-width: 768px) 50vw, 40vw"
              style={shown ? { viewTransitionName: `property-image-${p.slug}` } : undefined}
              alt={shown ? p.name : ''}
              aria-hidden={!shown}
              loading={i === 0 ? 'lazy' : 'eager'}
              decoding="async"
              // `onError` sets it too. A card whose picture 404s should settle on
              // the plain well, not shimmer for the rest of the session as though
              // something were still on its way.
              onLoad={i === 0 ? () => setImageLoaded(true) : undefined}
              onError={i === 0 ? () => setImageLoaded(true) : undefined}
              className={`absolute inset-0 h-full w-full object-cover transition-[transform,translate,scale,rotate,opacity] duration-700 ease-out group-hover:scale-[1.04] ${
                shown && imageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          )
        })}
        <span className="absolute left-2 top-2 rounded-full bg-void/70 px-2.5 py-1 font-body text-[11px] text-bone backdrop-blur-sm md:left-4 md:top-4 md:px-4 md:py-1.5 md:text-[13px]">
          {p.category}
        </span>
        {cap && <CapTag className="absolute right-2 top-2 md:right-4 md:top-4 md:px-3.5 md:py-1.5 md:text-[13px]" />}
        {cycles && (
          // Where in the set the card is. Marks, not controls — the whole card
          // is one link, and buttons inside it would be links inside a link.
          <div
            aria-hidden
            className="absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-void/55 to-transparent px-2.5 pb-2.5 pt-8 md:px-4 md:pb-3.5 md:pt-10"
          >
            {images.map((src, i) => (
              <span
                key={src}
                className={`h-1 rounded-full transition-[width,background-color] duration-500 ease-brand ${
                  i === active ? 'w-5 bg-bone' : 'w-1 bg-bone/50'
                }`}
              />
            ))}
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col px-4 py-3 md:p-6">
        <h3
          style={{ viewTransitionName: `property-title-${p.slug}` }}
          className="font-display text-[1.15rem] font-bold leading-tight tracking-[-0.01em] text-content md:text-[1.55rem]"
        >
          {p.name}
        </h3>
        <p className="mt-1 font-body text-[13px] leading-snug text-accent md:mt-2 md:text-[15px] md:leading-normal">{p.address}</p>

        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-[var(--color-line)] pt-2 md:mt-5 md:gap-x-6 md:gap-y-2 md:pt-4">
          {specsFor(p).map((spec) => (
            <span key={spec} className="font-body text-[13px] text-content/70 md:text-[14px]">
              {spec}
            </span>
          ))}
        </div>
      </div>
    </motion.article>
  )
}

export default function PropertiesPage() {
  const p = useSection('properties_page')
  // One card per development: a phased one is a single listing — see
  // collapsePhases — and its phases are reached from the switch on its page.
  const properties = useListings()
  const categories = useCategories()
  // The CAP / NNN deals (admin → CAP / NNN), open ones first in the teaser —
  // a sold deal is track record, not something to lead with on a listings page.
  const capListings = useCapListings()
  const capTeaser = [...capListings.filter((l) => l.status === 'listed'), ...capListings.filter((l) => l.status !== 'listed')]
  const navigate = useNavigate()

  // Every property record rather than the collapsed listings: a phase is its
  // own record, and its units are real units a tenant can take. Collapsing
  // them is right for the property grid — one card per development — and
  // wrong here, where it would hide the inventory of every phase but the
  // first.
  const allProperties = useProperties()
  const loaded = usePropertiesLoaded()

  // Which half of the collection is on screen, and how it is narrowed — all
  // of it in the URL so a filtered view can be sent to someone. That is the
  // point of the controls: "every available unit over 2,000 sq ft at POW
  // Leander" is a link a leasing agent pastes into an email, not a sequence
  // of clicks they have to describe.
  //
  // Held in React state and written back on a short delay rather than driven
  // from the URL directly. Every keystroke in the search field would otherwise
  // be a router update, and the input would render a frame behind the typing.
  // Replaced rather than pushed, for the reason the view toggle always was:
  // narrowing a list is reading one page, and pushing would turn the back
  // button into an undo for every character typed.
  const [params, setParams] = useSearchParams()
  // Read once, on mount. The URL is where a filtered view is *published*, not
  // where it is kept: after mount this state is the source and the URL follows
  // it, so re-reading would fight the debounce below.
  const [filters, setFilters] = useState(() => readFilters(params))
  const [viewState, setViewState] = useState(() =>
    ['units', 'cap'].includes(params.get('view')) ? params.get('view') : 'properties',
  )

  // The category is a property of the development, so a unit inherits the one
  // its property carries — the same pills filter both views.
  const allUnits = useMemo(() => collectUnits(allProperties), [allProperties])
  // No unit anywhere in the portfolio — the same call the homepage's unit
  // panel makes. The toggle is withheld rather than offered and emptied: a
  // "Units 0" tab is an invitation to a blank page.
  const hasUnits = allUnits.length > 0
  const hasCaps = capListings.length > 0
  const view = (viewState === 'units' && hasUnits) || (viewState === 'cap' && hasCaps) ? viewState : 'properties'

  const paramsRef = useRef(params)
  paramsRef.current = params
  useEffect(() => {
    const id = window.setTimeout(() => {
      const next = writeFilters(paramsRef.current, filters)
      // The choice, not `view`: before the deals are in, a refresh would drop it.
      if (viewState !== 'properties') next.set('view', viewState)
      else next.delete('view')
      if (next.toString() !== paramsRef.current.toString()) setParams(next, { replace: true })
    }, 220)
    return () => window.clearTimeout(id)
  }, [filters, viewState, setParams])

  // What the grid is filtered by, which lags what the field shows by at most
  // a frame. The search field has to stay at the speed of typing; the grid
  // below it is a few dozen photographs and can arrive a beat later without
  // anyone noticing. React drops intermediate values on its own, so a fast
  // typist never renders a grid for a half-typed word.
  const applied = useDeferredValue(filters)

  /* The pipeline, run for both halves of the collection whether or not the
     reader is looking at them: the view toggle carries each one's count, and a
     search that finds nothing under Properties but eleven units should say so
     on the tab rather than leaving the reader to go and look. Five listings
     and a few hundred units is nothing to score twice. */
  /* A phased development is one card and several records, and the card is the
     first phase — which carries only that phase's units. Looking the tenants
     up per development rather than per record is what keeps a shop in Phase II
     findable from the card that represents it. Keyed by the phase base, with
     an unphased property keyed by its own slug, which is its own group of
     one. */
  const tenantsFor = useMemo(() => {
    const phaseFor = phaseOf(allProperties)
    const byBase = new Map()
    for (const record of allProperties) {
      const key = phaseFor(record)?.base ?? record.slug
      byBase.set(key, `${byBase.get(key) ?? ''} ${tenantText(record)}`)
    }
    return (listing) => byBase.get(phaseFor(listing)?.base ?? listing.slug) ?? ''
  }, [allProperties])

  // Likewise per development: a CAP deal in Phase II marks the one card. Sold
  // ones are not a reason to open it.
  const hasCap = useMemo(() => {
    const phaseFor = phaseOf(allProperties)
    const baseOf = (record) => phaseFor(record)?.base ?? record.slug
    const open = new Set(
      allUnits.filter(({ unit }) => isCapUnit(unit) && unit.status !== 'sold').map(({ property }) => baseOf(property)),
    )
    return (listing) => open.has(baseOf(listing))
  }, [allProperties, allUnits])

  const propertyHits = useMemo(
    () => searchRows(properties, applied.q, (row) => propertyFields(row, tenantsFor(row))),
    [properties, applied.q, tenantsFor],
  )
  const unitHits = useMemo(() => searchRows(allUnits, applied.q, unitFields), [allUnits, applied.q])
  const caps = useMemo(
    () => filterCaps(searchRows(capListings, applied.q, capFields).map((h) => h.row), applied),
    [capListings, applied],
  )
  const propertyRanks = useMemo(() => new Map(propertyHits.map((h) => [h.row, h.rank])), [propertyHits])
  const unitRanks = useMemo(() => new Map(unitHits.map((h) => [h.row, h.rank])), [unitHits])
  const propertyFound = useMemo(() => propertyHits.map((h) => h.row), [propertyHits])
  const unitFound = useMemo(() => unitHits.map((h) => h.row), [unitHits])

  // An unset sort means each view's own default — the admin's order for
  // properties, availability-then-size for units — unless something was
  // typed, where the only order that makes sense is how well each row answers
  // it.
  const sort = applied.sort || (applied.q.trim() ? 'relevance' : '')

  const list = useMemo(() => {
    const rows = filterProperties(propertyFound, applied)
    return sortProperties(
      rows.map((row) => ({ row, rank: propertyRanks.get(row) ?? 0 })),
      sort,
    ).map((entry) => entry.row)
  }, [propertyFound, propertyRanks, applied, sort])

  const units = useMemo(() => {
    const rows = filterUnits(unitFound, applied)
    return sortUnits(
      rows.map((row) => ({ row, rank: unitRanks.get(row) ?? 0 })),
      sort,
    ).map((entry) => entry.row)
  }, [unitFound, unitRanks, applied, sort])

  /* Facet counts: how many rows each option would return with every *other*
     control still applied. Without them a visitor picks "Office" on a list
     already narrowed to one plaza, gets nothing, and cannot tell whether the
     portfolio has no offices or whether they simply chose two things that do
     not overlap. See countBy. */
  const categoryCounts = useMemo(
    () =>
      view === 'units'
        ? countBy(filterUnits(unitFound, applied, 'category'), (row) => row.property.category)
        : countBy(filterProperties(propertyFound, applied, 'category'), (row) => row.category),
    [view, unitFound, propertyFound, applied],
  )
  const statusCounts = useMemo(
    () => countBy(filterUnits(unitFound, applied, 'status'), (row) => row.unit.status || 'available'),
    [unitFound, applied],
  )
  const sizeCounts = useMemo(() => {
    const rows = filterUnits(unitFound, applied, 'size')
    return new Map(SIZE_TIERS.map((t) => [t.id, rows.filter((row) => t.test(row.sf)).length]))
  }, [unitFound, applied])
  const propertyCounts = useMemo(
    () => countBy(filterUnits(unitFound, applied, 'property'), (row) => row.property.slug),
    [unitFound, applied],
  )

  // Only developments that actually hold units, named A–Z — the select is a
  // way to get to a known plaza's inventory, and a listing with nothing in it
  // is an option that can only ever empty the grid.
  const unitProperties = useMemo(() => {
    const seen = new Map()
    for (const row of allUnits) if (!seen.has(row.property.slug)) seen.set(row.property.slug, row.property)
    // Public names drop the phase, so two phases of one development would be the
    // same option twice. Those keep the stored name.
    const all = [...seen.values()]
    const names = all.map((p) => p.name)
    const twice = new Set(names.filter((name, i) => names.indexOf(name) !== i))
    return all
      .map((p) => (twice.has(p.name) ? { ...p, name: storedName(p) } : p))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)))
  }, [allUnits])
  const unitStatusList = useMemo(() => statusOptions(allUnits), [allUnits])

  const active = countActive(applied, view)
  const totals = { properties: properties.length, units: allUnits.length, cap: capListings.length }
  const found = { properties: list.length, units: units.length, cap: caps.length }
  const total = totals[view]
  const shown = found[view]
  // "71 units" until something is set, then "12 of 71 units" — the
  // denominator is what says the controls are doing something, and printing
  // it before they are would be noise.
  const counted = plural(total, ...VIEW_NAMES[view])
  const summary = !loaded ? 'Loading' : active === 0 ? counted : `${shown} of ${counted}`

  const [unitsShown, setUnitsShown] = useRemembered('units-shown', UNIT_PAGE)
  // A new filter is a new list, so the "show more" clicks spent on the old one
  // don't carry over — otherwise switching to a category with six units would
  // land on a page already scrolled past its own end. Only on a change: coming
  // back to the page is the same list, and keeps them.
  const listKey = JSON.stringify([view, applied])
  const lastList = useRef(listKey)
  useEffect(() => {
    if (lastList.current === listKey) return
    lastList.current = listKey
    setUnitsShown(UNIT_PAGE)
  }, [listKey, setUnitsShown])
  // Across every listing, not the filtered list: a photograph shared with a
  // listing that is filtered out is still not this one's own. Listings, not
  // records, so two phases of one development sharing photographs does not
  // disqualify them — those are that development's own.
  const shared = sharedImages(properties)
  const openProperty = async (property) => {
    const path = `/properties/${property.slug}`
    const root = document.documentElement
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    // The route is lazy and AnimatePresence holds the outgoing listing for its
    // exit. Warm the chunk first, then keep the View Transition update pending
    // until the matching hero is truly mounted; otherwise Chrome snapshots the
    // outgoing page twice and there is no destination element to morph into.
    await import('./PropertyDetailPage')

    if (!document.startViewTransition || reduced) {
      navigate(path)
      return
    }

    root.classList.add('property-route-transition')
    flushSync(() => {
      window.dispatchEvent(new CustomEvent('prime:property-transition', { detail: true }))
    })
    const transition = document.startViewTransition(async () => {
      flushSync(() => navigate(path))

      await new Promise((resolve) => {
        const deadline = performance.now() + 1600
        const waitForHero = () => {
          const hero = document.querySelector(`[data-property-hero="${property.slug}"]`)
          if (hero || performance.now() >= deadline) {
            resolve()
            return
          }
          setTimeout(waitForHero, 16)
        }
        waitForHero()
      })
    })

    transition.finished.finally(() => {
      root.classList.remove('property-route-transition')
      window.dispatchEvent(new CustomEvent('prime:property-transition', { detail: false }))
    })
  }
  // PrimePill is a plain anchor, which is right for the homepage hero's hash
  // link but would hard-navigate a route. Both handlers take the click back off
  // the browser: one hands it to Lenis so the jump down the page is smooth like
  // every other in-page link, the other to the router so /contact doesn't
  // reload the app.
  const onBrowse = (e) => {
    const href = p.ctaHref || '#collection'
    if (!href.startsWith('#')) return
    e.preventDefault()
    lenis.current?.scrollTo(href, { offset: -20 })
  }

  const onTour = (e) => {
    const href = p.ctaSecondaryHref || '/contact'
    if (!href.startsWith('/')) return
    e.preventDefault()
    navigate(href)
  }

  return (
    <div>
      {/* ── Hero ─────────────────────────────────────────────── */}
      {/* Centred copy over the portfolio's own figures. The map that used to
          carry this fold is gone — see PropertiesHero for why — and with it the
          viewport-height floor it needed, so the collection below now starts
          within reach of the first scroll. */}
      <PropertiesHero properties={properties}>
        {/* Same treatment as the homepage hero — display face, bold, uppercase,
            the same tight leading and tracking — at a smaller size. */}
        <motion.div variants={stagger} initial="hidden" animate="show" className="text-center">
          {p.heroEyebrow && (
            <motion.p
              variants={rise}
              className="flex items-center justify-center gap-3 font-body text-[11px] font-bold uppercase tracking-[0.28em] text-accent"
            >
              <span aria-hidden className="h-px w-8 bg-accent/45" />
              {p.heroEyebrow}
              <span aria-hidden className="h-px w-8 bg-accent/45" />
            </motion.p>
          )}

          {/* Plain, not a motion child: its words carry their own masked rise,
              and a block-level lift on top would move each mask along with the
              word inside it — leaving nothing for the word to rise out of.

              The `dvh` term this clamp used to carry is gone with the fold that
              justified it. It existed so a short window would shrink the type
              rather than push the buttons down onto the map pins; with no pins
              to protect it would only shrink the headline to make room for
              nothing (DESIGN.md §2). */}
          {/* The page's one h1 — the hero headline is its title, and the page
              had no h1 at all, which search engines and screen readers both
              use to say what a page is about. */}
          <h1 className="mx-auto mt-3 max-w-[18ch] font-display md:mt-5 font-bold uppercase leading-[1.03] tracking-tight text-content [font-size:clamp(1.85rem,4.2vw,3.4rem)]">
            <MaskedHeading text={p.heroHeading} accentClass="italic text-accent" />
          </h1>

          {p.heroParagraph && (
            /* Type comes from the homepage lede — same 15px, same leading, same
               weight of grey — so the two heroes speak at one volume. Only the
               measure differs: that lede is set left in a column beside the
               visual, where 480px is what makes it a column, while this one is
               centred under a full-width heading and at that width breaks into
               three stub lines. 40rem is the measure the design sets, and it
               lands the same copy on two balanced lines. */
            <motion.p
              variants={rise}
              className="mx-auto mt-4 max-w-[40rem] md:mt-7 font-body text-[15px] leading-relaxed text-content/70"
            >
              {p.heroParagraph}
            </motion.p>
          )}

          <motion.div
            variants={rise}
            className="mt-5 flex flex-wrap items-center justify-center gap-3 md:mt-9 md:gap-4"
          >
            <PrimePill href={p.ctaHref || '#collection'} onClick={onBrowse}>
              {p.ctaLabel}
            </PrimePill>
            <PrimePill variant="outline" href={p.ctaSecondaryHref || '/contact'} onClick={onTour}>
              {p.ctaSecondaryLabel}
            </PrimePill>
          </motion.div>
        </motion.div>
      </PropertiesHero>

      {/* ── The curated collection ───────────────────────────── */}
      {/* Ground, gutter, rhythm and measure are the homepage's — `bg-base
          px-gutter py-20 text-content md:py-28` is what every
          section on the landing page sets, and this band was running its own
          `bg-surface px-6` with no measure at all. The gutter is the visible
          half: `px-gutter` reaches 6.25rem on a wide display against the fixed
          3rem this had, so the grid now starts on the same vertical as the
          homepage's cards instead of sitting 2rem wider than everything else on
          the site. */}
      <section
        id="collection"
        data-band="light"
        className="bg-base px-gutter py-section text-content md:py-28"
      >
        {/* The 1560px measure every homepage section sets. Without it this grid
            was the one band on the site with no ceiling, so on a wide display it
            ran three cards across a 2400px row while the landing page above it
            held its column. */}
        <div className="mx-auto max-w-[1560px]">
          {/* The section-level reveal in `SectionRevealController` un-blurs this
            whole band the moment its top edge enters view — and this band is
            over 1700px tall, so on its own it means the grid at the bottom
            finished animating about 1500px before anyone scrolled to it. The
            section entrance introduces the band; these interior reveals are
            what actually meet the reader on the way down. */}
          <RevealGroup className="grid gap-3 md:grid-cols-[1.1fr_1fr] md:items-end md:gap-8">
            <div>
              {/* inline-block because a transform on an inline box is ignored
                outright — the lift would silently do nothing here. */}
              {p.curatedEyebrow && (
                <motion.span
                  variants={rise}
                  className="inline-block font-body text-[14px] uppercase tracking-[0.14em] text-accent"
                >
                  {p.curatedEyebrow}
                </motion.span>
              )}
              {/* Safe as a motion child, unlike the hero above: this heading is
                `renderEmphasis`, not `MaskedHeading`, so there are no per-word
                masks for a block-level lift to drag along with their words. */}
              <motion.h2
                variants={rise}
                className="mt-2 font-display text-[1.6rem] font-bold leading-[1.1] tracking-[-0.02em] text-content md:mt-4 md:text-[3rem]"
              >
                {renderEmphasis(p.curatedHeading)}
              </motion.h2>
            </div>
            {p.curatedParagraph && (
              <motion.p
                variants={rise}
                className="font-body text-[15px] leading-[1.6] text-content/70 md:text-[16px] md:leading-[1.7]"
              >
                {p.curatedParagraph}
              </motion.p>
            )}
          </RevealGroup>

          {/* Search and filters. One `variants={rise}` child rather than a
            staggered row of controls: a filter bar that deals itself in piece
            by piece is a bar you cannot use until it has finished, and this
            one is the first thing a visitor who knows what they want reaches
            for. */}
          <RevealGroup className="mt-5 md:mt-12">
            <motion.div variants={rise}>
              <CollectionFilters
                views={VIEWS.filter((v) => v.id === 'properties' || (v.id === 'units' ? hasUnits : hasCaps))}
                view={view}
                onView={setViewState}
                viewCounts={found}
                categories={categories}
                categoryCounts={categoryCounts}
                filters={filters}
                onChange={setFilters}
                onClear={() => setFilters({ ...EMPTY_FILTERS, sort: filters.sort })}
                statuses={unitStatusList}
                statusCounts={statusCounts}
                sizeCounts={sizeCounts}
                properties={unitProperties}
                propertyCounts={propertyCounts}
                activeCount={active}
                summary={summary}
              />
            </motion.div>
          </RevealGroup>

          {!loaded ? (
            <DataPending of="properties" className="mt-6 min-h-[28rem]" />
          ) : shown === 0 ? (
            <NoResults
              view={view}
              filters={applied}
              counts={found}
              onView={setViewState}
              onClear={() => setFilters({ ...EMPTY_FILTERS, sort: filters.sort })}
            />
          ) : view === 'cap' ? (
            <CapListingGrid items={caps} phoneLimit={8} className="mt-4 md:mt-6" />
          ) : view === 'properties' ? (
            /* mt-6, not mt-12. The results line directly above is this grid's
               caption — it counts these cards and orders them — so it binds
               tight to them, and the generous interval sits above it, between
               the controls and what they produced. */
            <motion.div layout className="mt-4 grid grid-cols-1 gap-2.5 md:mt-6 md:gap-7 md:grid-cols-2 lg:grid-cols-3">
              <AnimatePresence mode="popLayout">
                {list.map((pr, i) => (
                  <Card key={pr.slug} p={pr} index={i} shared={shared} cap={hasCap(pr)} onOpen={() => openProperty(pr)} />
                ))}
              </AnimatePresence>
            </motion.div>
          ) : (
            <>
              {/* A column narrower than the property grid's: a unit card is a
                photograph, four short facts and one action, and at the
                property card's width it runs out of content long before it
                runs out of card. Four across the 1560px measure is the
                23.25rem the same card is drawn at on the homepage. */}
              <div className="mt-4 grid grid-cols-1 gap-3 md:mt-6 md:gap-7 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {units.slice(0, unitsShown).map((row) => (
                  <UnitReveal
                    // Building and unit both: `unit.index` counts within its
                    // own building, so unit 6 of B-06 and unit 6 of B-07 would
                    // otherwise collide on one key.
                    key={`${row.property.slug}-${row.building?.building}-${row.unit.index}`}
                  >
                    <UnitCard {...row} className="h-full" />
                  </UnitReveal>
                ))}
              </div>

              {unitsShown < units.length && (
                <div className="mt-5 flex justify-center md:mt-12">
                  <button
                    type="button"
                    onClick={() => setUnitsShown((n) => n + UNIT_PAGE)}
                    className="inline-flex min-h-12 items-center gap-2.5 rounded-full border border-[var(--color-line)] px-7 font-body text-[14px] font-semibold uppercase tracking-[0.1em] text-content/75 transition-colors duration-300 hover:border-accent/60 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
                  >
                    Show more units
                    <span className="numeral text-content/60">{units.length - unitsShown} left</span>
                  </button>
                </div>
              )}
            </>
          )}

          {/* ── Top CAP properties ──────────────────────────────────────────
              A teaser of the invest page's curated CAP / NNN list, not a second
              list of its own — same hook, same card, same CMS entries, so a
              listing curated there appears here the moment it is added.

              It sits under the grid rather than beside it because it answers a
              different question: the grid is "what is for sale", this is "what
              is already producing income". Three cards and a way through, on
              the reasoning that anyone who reads past three is better served by
              the invest page, where the lease structure and the rest of the
              track are explained rather than implied.

              Renders nothing at all when the curated list is empty. The invest
              page has an empty state because that section is the whole point of
              the page it is on; here it would be a heading over a hole. */}
          {view !== 'cap' && capTeaser.length > 0 && (
            <div className="mt-8 border-t border-line pt-8 md:mt-24 md:pt-20">
              <RevealGroup className="grid gap-3 md:grid-cols-[1.1fr_1fr] md:items-end md:gap-8">
                <div>
                  <motion.span
                    variants={rise}
                    className="inline-block font-body text-[14px] uppercase tracking-[0.14em] text-ember"
                  >
                    Top CAP properties
                  </motion.span>
                  <motion.h2
                    variants={rise}
                    className="mt-2 font-display text-[1.6rem] font-bold leading-[1.1] tracking-[-0.02em] text-content md:mt-4 md:text-[2.5rem]"
                  >
                    Already stabilized, already earning
                  </motion.h2>
                </div>
                <motion.p
                  variants={rise}
                  className="font-body text-[15px] leading-[1.6] text-content/70 md:text-[16px] md:leading-[1.7]"
                >
                  Income-producing properties structured for CAP / NNN investment — tenants cover
                  taxes, insurance and maintenance.
                </motion.p>
              </RevealGroup>

              <CapListingGrid items={capTeaser} limit={3} className="mt-4 md:mt-12" />

              <div className="mt-4 flex justify-center md:mt-10">
                {/* Every deal, with its own page each, lives at /cap-properties. */}
                <Link
                  to="/cap-properties"
                  className="group inline-flex min-h-12 items-center gap-2.5 rounded-full border border-[var(--color-line)] px-7 font-body text-[14px] font-semibold uppercase tracking-[0.1em] text-content/75 transition-colors duration-300 hover:border-ember/60 hover:text-ember focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
                >
                  Show more
                  <ArrowRight className="size-4 transition-transform duration-300 ease-brand group-hover:translate-x-1" />
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* <Marquee /> */}
      <Services />
    </div>
  )
}
