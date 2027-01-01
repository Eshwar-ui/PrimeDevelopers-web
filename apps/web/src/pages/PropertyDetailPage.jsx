import { useEffect, useRef, useState } from 'react'
import { motion } from 'motion/react'
import { useLocation, useParams, useSearchParams, Link } from 'react-router-dom'
import DataPending from '../components/DataPending'
import MapEmbed from '../components/MapEmbed'
import CountUp from '../components/CountUp'
import { rise, stagger, inViewOnce } from '../lib/motion'
import { useProperty, usePropertiesLoaded, useSection } from '../context/ContentContext'
import { useSectionNav } from '../hooks/useSectionNav'
import { useRemembered } from '../hooks/useRemembered'
import { savedScroll } from '../lib/scrollMemory'
import PrimePill from '../components/PrimePill'
import FloorPlanSection from '../components/FloorPlanSection'
import SiteModelSection from '../components/SiteModelSection'
import { hasSiteModel } from '../lib/siteModel'
import { imageAlt, sized } from '../lib/images'
import { coverImage } from '../lib/covers'
import { usePropertyHead } from '../hooks/usePropertyHead'
import { countBuilding } from '../lib/unitTotals'
import { isComingSoon } from '../lib/propertyStatus'
import Prose from '../components/Prose'
import ReadMore from '../components/ReadMore'
import PropertyPricingTables from '../components/PropertyPricingTables'
import PropertyLots from '../components/PropertyLots'
import VideoFacade from '../components/VideoFacade'
import { scrollToElement } from '../lib/scrollToElement'
import { layoutChanged } from '../lib/layoutChanged'
import PropertyHero from '../components/PropertyHero'
import PropertyGallery from '../components/PropertyGallery'
import PropertyDetailNav from '../components/PropertyDetailNav'
import SectionTag from '../components/SectionTag'
import HighlightCards from '../components/HighlightCards'
import ResourceSection from '../components/ResourceSection'


const PROPERTY_GALLERY_LIMIT = 3

export default function PropertyDetailPage() {
  const { slug } = useParams()
  const property = useProperty(slug)
  const loaded = usePropertiesLoaded()
  const t = useSection('property_detail_page')
  const go = useSectionNav()
  const [searchParams] = useSearchParams()
  const [chosenTab, setTab] = useRemembered('building', 0)
  // A remembered building may have gone since.
  const tab = property?.detail?.floorPlans?.buildings?.[chosenTab] ? chosenTab : 0
  const [openArea, setOpenArea] = useState(0)
  const [mapOpen, setMapOpen] = useState(false) // phones only; see the map below
  usePropertyHead(property)

  // A unit link from the homepage arrives as `?building=…&unit=…`. On the
  // per-building path the building is a tab, so it has to be opened here
  // before FloorPlanSection — which reads `?unit=` for itself — can find the
  // unit in it. The site-model path handles both parameters internally and is
  // deliberately left alone.
  //
  // Named rather than indexed on purpose: a tab index would break the moment
  // the client reorders buildings in the admin, and these links are shared.
  const linkedBuilding = searchParams.get('building')
  useEffect(() => {
    if (!linkedBuilding || hasSiteModel(property)) return
    const buildings = property?.detail?.floorPlans?.buildings ?? []
    const index = buildings.findIndex(
      (b) => String(b.building ?? '').trim().toLowerCase() === linkedBuilding.trim().toLowerCase(),
    )
    // An unknown building is not an error — the page opens on its first tab,
    // which is what a stale shared link should do.
    if (index >= 0) setTab(index)
  }, [linkedBuilding, property, setTab])

  // Bring the plan to the visitor, once, on arrival.
  //
  // Guarded by a ref rather than by empty deps: `property` arrives from the
  // content fetch, so on a cold load the section does not exist yet on the
  // first pass and an arrival-only effect would scroll to nothing. The ref is
  // what keeps it to once — FloorPlanSection rewrites `?unit=` on every
  // click, and re-running would drag the page back up under the visitor.
  const linkedUnit = searchParams.get('unit')
  const { key } = useLocation()
  // Back or a refresh: the reader's own place is restored instead.
  const [returning] = useState(() => savedScroll(key) != null)
  const hasScrolled = useRef(returning)
  const cancelScroll = useRef(null)

  // Unmount-only teardown, and it resets the guard — see the matching note in
  // SiteModelSection. Returning the canceller from the effect below instead
  // would cancel the scroll on the visitor's first unit click, and would stop
  // it running at all under StrictMode.
  useEffect(
    () => () => {
      cancelScroll.current?.()
      cancelScroll.current = null
      hasScrolled.current = returning
    },
    [returning],
  )

  useEffect(() => {
    if (hasScrolled.current) return
    if ((!linkedUnit && !linkedBuilding) || !property || hasSiteModel(property)) return
    const section = document.getElementById('floor-plans')
    if (!section) return
    hasScrolled.current = true
    cancelScroll.current = scrollToElement(section)
  }, [property, linkedBuilding, linkedUnit])

  // Nothing to say yet: on a slow connection this page used to announce
  // "Property not found" until the list arrived.
  if (!property && !loaded) return <DataPending of="properties" />

  if (!property) {
    return (
      <section
        data-band="light"
        className="flex min-h-[70vh] flex-col items-center justify-center gap-6 bg-base px-6 text-center"
      >
        <h1 className="font-display text-3xl font-bold tracking-[-0.01em] text-content">
          {t.notFoundHeading}
        </h1>
        <Link
          to="/properties"
          className="font-body text-[14px] uppercase tracking-[0.14em] text-accent transition-colors duration-300 hover:text-prime-deep"
        >
          {t.notFoundBackLabel}
        </Link>
      </section>
    )
  }

  const d = property.detail
  // Land sold by the lot (Rio Ranch): no buildings, one card per lot. Such a
  // page keeps its lot cards whether or not it has a 3D site model — the model
  // sits above them (PropertyLots) instead of replacing the section, which is
  // what a model does on a page of buildings.
  const isLand = !(d?.floorPlans?.buildings?.length > 0) && d?.lots?.rows?.length > 0
  const hasPricing = d?.pricing?.units?.rows?.length > 0 || d?.pricing?.capRate?.rows?.length > 0
  // Whether the page has the #floor-plans section, in any of its four forms below.
  const hasPlans = hasSiteModel(property) || isLand || d?.floorPlans?.buildings?.length > 0 || hasPricing
  const gallery = (property.gallery ?? []).filter(Boolean)
  // Use several gallery frames so the overview feels like a property tour
  // rather than a single hero followed by an empty reserved area.
  const overviewImages = gallery.filter((src) => src !== property.image).slice(0, PROPERTY_GALLERY_LIMIT)
  // The hero and the overview mosaic have shown these already. Every later
  // section draws on what's left, so the same two photographs no longer turn
  // up four times down one page.
  const shown = new Set([coverImage(property, 'detailHero'), property.image, ...overviewImages])
  const unseen = gallery.filter((src) => !shown.has(src))
  // Tenants' own storefronts where the unit records carry them — that is what
  // "businesses already open" means — and unseen gallery frames otherwise.
  // A sold unit counts by its status: the API withholds its owner's name
  // (apps/api/src/modules/properties/public-property.ts), so it has no tenant
  // here to go by.
  const storefrontUnits = (d?.floorPlans?.buildings ?? [])
    .flatMap((b) => b.unitList ?? [])
    .filter((u) => (u.tenant || u.status === 'sold') && u.status !== 'available' && u.images?.[0])
  const storefronts = [...new Set(storefrontUnits.map((u) => u.images[0]))]
  const establishedImages = (storefronts.length >= 4 ? storefronts : unseen).slice(0, 4)
  // These cards are photographs only, so the alt is all that says whose shop
  // it is. The API sends `tenant` only for a business the client
  // publishes, never a private owner; without one the card falls back to the
  // unit label.
  const establishedAlt = (src) => {
    const unit = storefrontUnits.find((u) => u.images[0] === src)
    if (unit?.tenant) return `${unit.tenant} at ${property.name}`
    return (
      imageAlt(property, src) ||
      `Storefront at ${property.name}${unit?.label ? `, unit ${unit.label}` : ''}`
    )
  }
  const posters = unseen.filter((src) => !establishedImages.includes(src))
  // Guarded: a property with no buildings yet would divide 0 by 0 and render
  // "(NaN% currently reserved.)" in the enquiry copy.
  const soldPct = property.buildings > 0 ? Math.round((property.sold / property.buildings) * 100) : 0
  // Unit counts in CMS copy come from the same three fields as the hero's
  // availability strip — the totals the Prime Tracker sync writes — so a
  // figure typed into a stat can no longer disagree with the strip.
  const unitTokens = (text) =>
    String(text ?? '')
      .replace('{totalUnits}', property.buildings ?? '')
      .replace('{availableUnits}', property.available ?? '')
      .replace('{reservedUnits}', property.sold ?? '')
  const floorIntro = d?.floorPlans?.intro?.heading && (
    // Uncapped, like the plan and rail beneath it: capped to 1560 it started
    // 80px right of the content it introduces on a 1920 screen.
    <div className="mb-5 md:mb-12">
      <h2 className="max-w-[24ch] text-balance font-display font-bold leading-[1.08] tracking-[-0.02em] text-content text-[1.6rem] md:[font-size:clamp(1.9rem,3.4vw,3rem)]">
        {d.floorPlans.intro.heading}
      </h2>
      <ReadMore lines={3} className="mt-3 max-w-[68ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-6 md:leading-[1.7]">
        <Prose text={d.floorPlans.intro.body} />
      </ReadMore>
    </div>
  )
  const faqs = (d?.faqs ?? []).filter((f) => f?.question && f?.answer)

  return (
    <div>
      {/* ── Hero ─────────────────────────────────────────────── */}
      <PropertyHero
        property={property}
        soldPct={soldPct}
        onEnquire={() => go(`/contact?property=${property.id}&from=/properties/${property.slug}`)}
      />

      {/* ── Section rail ─────────────────────────────────────── */}
      {/* Directly under the hero so it sticks from the moment the hero clears,
          and sharing the hero's own enquiry target rather than carrying a
          second one — two routes to the same form is how they drift apart.

          It decides its own tabs by looking for the section ids below, so
          nothing here has to be kept in step with which bands a given property
          renders. */}
      <PropertyDetailNav
        property={property}
        onEnquire={() => go(`/contact?property=${property.id}&from=/properties/${property.slug}`)}
      />

      {/* ── Overview ─────────────────────────────────────────── */}
      {/* Three full-width blocks stacked down the section: the photography,
          the argument, the figures. Nothing sits beside anything else at the
          top level, so each block gets the whole measure and the eye moves
          straight down — show the place, explain it, then prove it.

          The copy and the figures stand on panels rather than on the section
          ground. They are two objects, and a hairline between them read as one
          continuous column of text. `surface-alt` is the fill because it
          separates from `base` in both themes (#eeeeee on white, #10191f on
          #0b1216); a `surface` panel would have been the same white as the
          ground in light and a raised card only in dark, which is the
          one-idiom-two-themes failure DESIGN.md §1 warns about.

          The figures stay out of the copy block, as they always have: they
          describe the development rather than the frontages above them, and in
          a half-width column at 1024px three unwrappable numerals had ~390px
          and overflowed their own panel. On their own row they have room for a
          fourth. */}
      {d?.overview?.heading && (
        <section id="overview" data-band="light" className="bg-base px-gutter py-section md:py-28">
          <div className="mx-auto max-w-[1560px]">
            {/* Each photo has its own frame. The lead image spans the first
                two desktop columns, while the remaining views fill the grid
                so no image depends on an absolutely positioned sibling for
                its height. */}
            {overviewImages.length > 0 && (
              <motion.div
                variants={stagger}
                initial="hidden"
                whileInView="show"
                viewport={inViewOnce}
                className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 lg:h-[clamp(30rem,43vw,42rem)] lg:grid-rows-2"
              >
                {overviewImages.map((image, index) => (
                  <motion.div
                    key={`${image}-${index}`}
                    variants={rise}
                    className={`h-44 min-h-0 overflow-hidden md:h-48 rounded-panel border border-line bg-surface-alt lg:h-auto ${
                      // The lead frame alone on a phone: three stacked photos
                      // put the copy 380px further down the tallest section.
                      index === 0 ? 'sm:col-span-2 lg:col-span-2 lg:row-span-2' : 'hidden sm:block'
                    }`}
                  >
                    <img
                      src={sized(image, index === 0 ? 'full' : 'card')}
                      alt={imageAlt(property, image)}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover transition-transform duration-700 ease-brand hover:scale-[1.04]"
                    />
                  </motion.div>
                ))}
              </motion.div>
            )}
            {/* The argument and its figures, on one panel under the mosaic.

                They were two panels with a gap between them, which set the
                figures up as a separate object that happened to follow — and
                they are not a separate object: "150,638 SFT" is the evidence
                for the sentence directly above it, and the pill is what the
                whole panel is asking you to do about it. One card with a rule
                across it says that; two cards said the reader had finished
                something and started something else.

                Inside, two parts. The copy runs as two columns — what the place
                is on the left, what that means on the right — split 0.9/1.25
                rather than evenly, because the heading is a two-line statement
                and the body is a paragraph, and an even split leaves the left
                column half empty while squeezing the right one under its
                measure. The body drops to meet the heading's first line when
                there is an eyebrow above it, and sits flush with the heading
                when there isn't; aligned to the eyebrow instead, it floated
                above the sentence it answers. */}
            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="show"
              viewport={inViewOnce}
              className="mt-3 rounded-panel bg-surface-alt px-5 py-6 sm:px-10 md:mt-6 md:px-12 md:py-14"
            >
              {/* Three children of one grid rather than a column beside a
                  paragraph, and that is what aligns the two.

                  The eyebrow takes row 1 on its own; the heading and the body
                  share row 2. So the body starts exactly where the heading
                  starts, whatever the eyebrow's height and whatever the
                  heading's clamp has resolved to at this width. It was a
                  `lg:mt-10` guess at that offset before, fitted to one viewport
                  — and since the heading is sized in `vw` and the eyebrow in
                  `px`, the gap it was compensating for changes with the window,
                  so the two texts drifted apart on either side of wherever the
                  guess happened to be right.

                  `mt-4` on both of them, not a `gap-y`: it is the space under
                  the eyebrow on a phone, where this is one column, and inside
                  row 2 it lands on the heading and the body equally and cancels
                  out. Only one `lg:mt-*` is ever written, because two would
                  resolve by stylesheet order rather than by the order they are
                  listed here. */}
              <div className="grid gap-x-16 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.35fr)] lg:items-start">
                {d.overview.eyebrow && (
                  <motion.div variants={rise} className="lg:col-start-1 lg:row-start-1">
                    <SectionTag>{d.overview.eyebrow}</SectionTag>
                  </motion.div>
                )}
                {/* The documented section-heading clamp (DESIGN.md §2), which
                    the highlights section below already uses. The 3.9vw/3.5rem
                    this carried made it the largest heading on the page at the
                    top end and — because a vw clamp climbs later than a `md:`
                    step — *smaller* than every heading beneath it from 768px to
                    about 1230px. The lead section cannot be the one that
                    undersells itself.

                    `text-balance` rather than a `ch` cap: the heading is CMS
                    copy of unknown length, and a hard measure that lands two
                    tidy lines on the seeded string turns a longer one into a
                    stub.

                    A sentence-length heading (the SEO copy runs ~80 characters,
                    twice any other on the page) drops a step and widens its
                    measure: at 3rem in 22ch it was a five-line wall beside the
                    body. Short headings keep the section size. */}
                <motion.h2
                  variants={rise}
                  className={`text-balance font-display font-bold leading-[1.08] tracking-[-0.02em] text-content lg:col-start-1 lg:row-start-2 ${
                    d.overview.heading.length > 60
                      ? 'max-w-[30ch] text-[1.35rem] max-md:leading-[1.16] md:[font-size:clamp(1.6rem,2.3vw,2.25rem)]'
                      : 'max-w-[22ch] text-[1.6rem] md:[font-size:clamp(1.9rem,3.4vw,3rem)]'
                  } ${
                    d.overview.eyebrow ? 'mt-2.5 md:mt-4' : ''
                  }`}
                >
                  {d.overview.heading}
                </motion.h2>
                {/* 62ch, not the 34rem this carried: that measure was set when
                    the paragraph ran under the heading in a single column, and
                    in a column of its own it left the text stopping halfway
                    across its own half of the panel. From lg the column itself
                    is the measure, and the grid gives it the larger share: at
                    three paragraphs the body, not the heading, sets the
                    panel's height, so its width is what shortens the panel. */}
                <motion.div
                  variants={rise}
                  className={`mt-3 max-w-[62ch] lg:max-w-[80ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-8 md:text-[18px] md:leading-[1.75] lg:col-start-2 lg:row-start-2 ${
                    d.overview.eyebrow ? 'lg:mt-4' : 'lg:mt-0'
                  }`}
                >
                  <ReadMore lines={5}>
                    <Prose text={d.overview.body} />
                  </ReadMore>
                </motion.div>
              </div>

              {/* The figures and the call to action, on one row under a rule,
                  because they make the same argument as the copy above: this is
                  the scale of the place, here is how you ask about it.

                  A hairline rather than the gap between two cards. It divides
                  the panel without breaking it — the two halves stay one
                  object, which is the point of merging them.

                  Ink numerals with quiet labels, and the pill the only
                  saturated mass on the row. The labels were accent blue, which
                  was defensible while the button lived up with the copy — with
                  the two side by side, a dozen blue words next to the one blue
                  thing you can click is a dozen reasons not to notice it.

                  The row renders whether or not there are figures. It was gated
                  on `stats.length` when the pill lived elsewhere; gating it now
                  would take the section's only call to action away with them. */}
              <div className="mt-4 flex flex-col gap-5 border-t border-line pt-4 md:mt-12 md:gap-8 md:pt-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
                {/* One wrapping row at every width.

                    Not a grid: the count is CMS copy — three today, two or four
                    as easily — so any fixed column count is one entry away from
                    an orphan with half a row of dead space beside it.

                    On a phone the numerals drop to 1.25rem so three sit across
                    375px ("150,638" is about 75px there). They were a ruled
                    list, one figure to a line, which spent 170px on three
                    numbers. */}
                {d.overview.stats?.length > 0 && (
                  <div className="flex w-full flex-wrap items-start gap-x-6 gap-y-3 md:w-auto md:gap-x-14 md:gap-y-0">
                    {d.overview.stats.map((stat) => ({ ...stat, value: unitTokens(stat.value) })).filter((s) => s.value).map((s, i) => (
                      <motion.div
                        key={`${s.label ?? ''}-${i}`}
                        variants={rise}
                        className="min-w-0"
                      >
                        <CountUp
                          value={s.value}
                          className="numeral block text-content text-[1.25rem] md:[font-size:clamp(1.6rem,2.1vw,2.1rem)]"
                        />
                        <span className="mt-1 block max-w-[15ch] font-body text-[12px] leading-snug text-content/60 md:mt-1.5 md:max-w-[18ch] md:text-[13px]">
                          {s.label}
                        </span>
                      </motion.div>
                    ))}
                  </div>
                )}
                {/* Unconditional. This was gated on `d.overview.flyer`, an
                    unrelated CMS field for a downloadable sheet, so a property
                    whose row simply had no flyer URL lost the section's only
                    call to action — invisible today because the seed sets it to
                    '#', and one blank field away from a persuade section with
                    nothing to click. */}
                {/* Full width on a phone, its drawn width from `sm`. Sitting at
                    its content width under a row of full-width figures, the
                    pill read as a loose object dropped into the corner of the
                    panel rather than as the thing the panel is asking you to
                    do. `justify-between` is what makes the stretched version
                    work: the flood pill is `pl-7 pr-1.5` around a label and a
                    disc, so widening it without it would leave both stranded at
                    the left edge with the rest of the lozenge empty. */}
                <motion.div variants={rise} className="w-full shrink-0 sm:w-fit">
                  {hasPlans ? (
                    <PrimePill
                      href="#floor-plans"
                      down
                      className="w-full justify-between sm:w-auto sm:justify-start"
                      onClick={(event) => {
                        event.preventDefault()
                        cancelScroll.current?.()
                        // The section's own scroll margin (96) is added to this: 144 in all,
                        // the height of the header and the section rail.
                        cancelScroll.current = scrollToElement(document.getElementById('floor-plans'), { offset: -48, wait: 0 })
                      }}
                    >
                      {t.overviewSiteLabel}
                    </PrimePill>
                  ) : (
                    <PrimePill
                      href="/contact"
                      className="w-full justify-between sm:w-auto sm:justify-start"
                      onClick={(event) => {
                        event.preventDefault()
                        go(`/contact?property=${property.id}&from=/properties/${property.slug}`)
                      }}
                    >
                      {t.overviewEnquireLabel}
                    </PrimePill>
                  )}
                </motion.div>
              </div>
            </motion.div>
          </div>
        </section>
      )}

      {/* ── Gateway for growth ───────────────────────────────────
          `bg-bone` / `text-ink` before this: fixed pigments, not role tokens.
          --color-bone is never overridden, so the section stayed a sheet of
          pure white with dark type in *both* themes — a blinding slab midway
          down an otherwise dark page. */}
      {d?.location?.heading && (
        <section id="location" data-band="light" className={`scroll-mt-24 bg-base px-gutter pb-section md:py-28 ${d.overview?.heading ? '' : 'pt-section'}`}>
          {/* Capped to the site measure like every other section on the page.
              Without it this was the one band running the full viewport, so at
              1730px the photograph and the copy pulled apart to the window
              edges while the section above and the section below both stopped
              at 1560 — the page looked like it lost its margins for one block. */}
          {/* `grid-cols-1` is `minmax(0, 1fr)`: with no column declared below
              `lg`, the implicit `auto` track grew to the gallery's thumbnail
              strip — 135 thumbnails wide — and the whole page scrolled
              sideways on a phone. */}
          <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-5 md:gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-20">
            {/* Every photograph the property holds, not the first five.
                This was a still frame with `gallery.slice(0, 5)` under it,
                which on Centro Plaza put 5 of 135 images on the page and left
                the other 130 reachable only through the admin. */}
            {/* Opens on a photograph the page hasn't shown yet; the ones the
                hero and mosaic used move to the end rather than leave. */}
            <div className="min-w-0">
              <PropertyGallery
                images={[...unseen, ...gallery.filter((src) => shown.has(src))]}
                label={property.name}
                altFor={(src) => imageAlt(property, src)}
              />
            </div>

            <div className="flex min-w-0 flex-col justify-center lg:pl-4">
              <SectionTag>{d.location.eyebrow}</SectionTag>
              <h2 className="mt-3 font-display text-[1.6rem] font-bold leading-[1.12] tracking-[-0.02em] text-content md:mt-6 md:text-[3rem] md:leading-[1.1]">
                {d.location.heading}
              </h2>
              {d.location.sub && <p className="mt-2 md:mt-3 font-display text-lg font-bold text-accent">{d.location.sub}</p>}
              <ReadMore lines={4} className="mt-3 max-w-[58ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-6 md:leading-[1.7]">
                <Prose text={d.location.body} />
              </ReadMore>
              {/* The carousel shows one frame at a time; the gallery page has
                  every photograph, paged. */}
              {gallery.length > 0 && (
                <div className="mt-3 md:mt-8">
                  <PrimePill href={`/properties/${property.slug}/gallery`} variant="outline">
                    View gallery
                  </PrimePill>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Floor plans ──────────────────────────────────────── */}
      {/* Straight after Location ("Prime opportunity"), at the owner's request,
          30 Dec 2026: the site overview comes before the businesses already
          open. The section rail reorders itself.

          A property with a tagged whole-site model gets that instead of the
          per-building tabs below — see SiteModelSection.jsx. The per-building
          path stays exactly as it is for every property that hasn't been
          re-tagged onto a site model yet. */}
      {hasSiteModel(property) && !isLand ? (
        <section
          data-band="light"
          id="floor-plans"
          className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-20"
        >
          <div className="mx-auto max-w-[1560px]">
            {floorIntro}
            <SiteModelSection property={property} />
            <PropertyPricingTables pricing={d?.pricing} />
          </div>
        </section>
      ) : d?.floorPlans?.buildings?.length > 0 && (
        <section
          data-band="light"
          id="floor-plans"
          className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-20"
        >
          <div className="mx-auto max-w-[1560px]">
            {/* `floorPlans.heading` and `.body` are deliberately not rendered.
                The design opens this section on the figures, and the stat cards
                plus the building tabs already say what it is. The fields remain in
                the CMS and on the record — editing them simply has no effect on
                this page any more. A property that wants a heading here sets
                `floorPlans.intro` instead, which no stale record carries. */}
            {floorIntro}

            {/* Four separate cards rather than the joined strip Overview uses.
                These are properties of the building currently selected below, so
                they have to look like they can change when the tab does — a
                welded strip reads as a fixed masthead. `Building No.` is dropped:
                the tabs directly beneath already name the building. */}
            <div className="grid grid-cols-2 gap-2 md:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] md:gap-4">
              {[
                ['Total Area', d.floorPlans.buildings[tab].area ? `${d.floorPlans.buildings[tab].area} SF` : null],
                ['Total Units', countBuilding(d.floorPlans.buildings[tab]).total || null],
                isComingSoon(property)
                  ? ['Coming Soon', countBuilding(d.floorPlans.buildings[tab]).byStatus['coming-soon']]
                  : ['Available Units', countBuilding(d.floorPlans.buildings[tab]).available],
                ['Parking', d.floorPlans.buildings[tab].parking || null],
                // A figure nobody has entered is left out, not shown as an empty card.
              ].filter(([, value]) => value != null).map(([label, value]) => (
                <div
                  key={label}
                  className="min-w-0 rounded-2xl border border-[var(--color-line)] bg-surface px-4 py-3 shadow-[0_18px_45px_-38px_rgba(20,28,33,.45)] md:px-7 md:py-6"
                >
                  <span className="font-body text-[11px] font-bold uppercase tracking-[0.16em] text-content/70">
                    {label}
                  </span>
                  <p className="mt-1.5 font-display text-[1.25rem] font-bold uppercase leading-none tracking-[-0.025em] text-content md:mt-3 md:text-[clamp(1.75rem,2.4vw,2.4rem)]">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            {d.floorPlans.buildings.length > 1 && (
              <div className="mt-4 flex max-w-full justify-start gap-2 overflow-x-auto pb-1">
                {d.floorPlans.buildings.map((b, i) => (
                  <button
                    key={b.building}
                    type="button"
                    onClick={() => setTab(i)}
                    aria-pressed={i === tab}
                    className={`min-h-12 shrink-0 rounded-xl border bg-surface px-5 py-3 font-body text-[15px] font-medium shadow-[0_12px_24px_-18px_rgba(20,28,33,.65)] transition-all duration-300 ${
                      i === tab
                        ? 'border-accent text-accent ring-1 ring-accent/20'
                        : 'border-[var(--color-line)] text-content hover:-translate-y-0.5 hover:border-content/30'
                    }`}
                  >
                    {b.building}
                  </button>
                ))}
              </div>
            )}
            {/* Interactive floor plan, or a placeholder until one is uploaded */}
            <div className="mt-3">
              {d.floorPlans.buildings[tab].planImage ||
              d.floorPlans.buildings[tab].model?.url ||
              d.floorPlans.buildings[tab].unitList?.length ? (
                <FloorPlanSection key={tab} building={d.floorPlans.buildings[tab]} propertyId={property.id} offer={d.offer} />
              ) : (
                <div className="flex h-[280px] items-center justify-center rounded-2xl border border-[var(--color-line)] bg-surface-alt md:h-[380px]">
                  <span className="eyebrow text-content/70">
                    Floor plan — {d.floorPlans.buildings[tab].building}
                  </span>
                </div>
              )}
            </div>
            <PropertyPricingTables pricing={d?.pricing} />
          </div>
        </section>
      )}
      {/* No buildings on the record yet, but a rate sheet and an intro: the
          section still opens on the intro and the pricing tables, without the
          building figures and tabs that have nothing to describe. POW Leander
          is the first such property — its building records are still to come. */}
      {!hasSiteModel(property) &&
        !isLand &&
        !(d?.floorPlans?.buildings?.length > 0) &&
        hasPricing && (
          <section
            data-band="light"
            id="floor-plans"
            className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-20"
          >
            <div className="mx-auto max-w-[1560px]">
              {floorIntro}
              <PropertyPricingTables pricing={d?.pricing} />
            </div>
          </section>
        )}
      {/* Land sold by the lot (Rio Ranch): no buildings, one card per lot.
          Same id as the floor plans, so the section rail's "Availability" tab
          and the hero's link land here. */}
      {isLand && (
        <section
          data-band="light"
          id="floor-plans"
          className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-20"
        >
          <div className="mx-auto max-w-[1560px]">
            <PropertyLots property={property} lots={d.lots} siteModel={d.siteModel} />
          </div>
        </section>
      )}

      {/* ── Established sites gallery — light intermission ────── */}
      {/* On `establishedImages`, not the gallery: the hero and the mosaic
          take the first frames, so a small gallery can leave nothing here. */}
      {d?.establishedSites?.heading && establishedImages.length > 0 && (
        <section data-band="light" className="bg-base px-gutter py-section md:py-28">
          <div className="mx-auto max-w-[1560px]">
            <SectionTag>{t.establishedSitesLabel}</SectionTag>
            <h2 className="mt-3 max-w-[24ch] font-display text-[1.6rem] font-bold leading-[1.12] tracking-[-0.02em] text-content md:mt-6 md:text-[3rem] md:leading-[1.1]">
              {d.establishedSites.heading}
            </h2>
            {/* Hovering a card takes it to ~40vw and the other three give up the
                width to pay for it, so nothing is ever covered: the row is a flex
                strip from md up and the hovered card's `flex-grow` goes 1 → 2.6.
                At 2.6 of 5.6 total it takes 46% of the free space, which lands
                between 37vw and 40vw from `lg` to `2xl` — the gaps and gutters
                are fixed pixels, so the share drifts slightly with the viewport.

                The row's height never changes, which is what keeps every card on
                the one baseline: the open card gets wider, not taller.

                The photo scales *inside* the card as it opens. Growing the frame
                alone only uncrops the picture — the zoom is what makes it read as
                the card coming forward.

                Below md it is a swipe row: a quarter-width card is unusable on
                a phone, there is no hover there to open it, and two rows of
                photographs is most of a screen. */}
            <div className="-mx-gutter mt-4 flex snap-x scroll-px-gutter gap-3 overflow-x-auto px-gutter md:mx-0 md:mt-12 md:h-[26rem] md:gap-5 md:overflow-visible md:px-0">
              {establishedImages.map((src, i) => (
                <div
                  key={i}
                  // `flex-grow` is the animated property, not `transform`. Every
                  // `scale-*` utility in Tailwind v4 compiles to the standalone
                  // `scale:` property rather than into `transform:`, so a
                  // `transition-[transform,translate,scale,rotate]` on a scaled element animates nothing
                  // and the change lands in a single frame.
                  className="group w-[64vw] shrink-0 snap-start overflow-hidden rounded-2xl bg-surface-alt transition-[flex-grow] duration-700 ease-brand motion-reduce:transition-none md:w-auto md:min-w-0 md:flex-1 md:hover:flex-[2.6]"
                >
                  <img
                    // 1600 rather than the `card` 1200: open, this is the widest
                    // card on the site, and at 2x on a wide display 1200 is soft.
                    src={sized(src, 1600)}
                    alt={establishedAlt(src)}
                    loading="lazy"
                    decoding="async"
                    className="h-40 w-full object-cover transition-[scale] duration-700 ease-brand group-hover:scale-[1.06] motion-reduce:transition-none md:h-full"
                  />
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── Ext. Facade photo strip ──────────────────────────── */}
      {/* Dark on purpose, and one of only two bands on this page that are.
          The elevation photographs are the thing being sold and they carry
          far more depth against a near-black ground than against paper — the
          same reason a gallery paints its walls dark behind bright work.
          Deliberately carries no data-band, so the navbar goes light over it. */}
      {d?.extFacade?.length > 0 && (
        <section id="media" className="scroll-mt-24 bg-void px-gutter py-section text-bone md:py-28">
          <div className="mx-auto max-w-[1560px]">
            <SectionTag tone="inv">{t.extFacadeLabel}</SectionTag>
            <div className="-mx-gutter mt-4 flex snap-x scroll-px-gutter gap-3 overflow-x-auto px-gutter md:mx-0 md:mt-10 md:grid md:grid-cols-4 md:gap-5 md:overflow-visible md:px-0">
              {d.extFacade.map(
                (src, i) =>
                  src && (
                    <div key={i} className="group w-[64vw] shrink-0 snap-start overflow-hidden rounded-2xl bg-carbon md:w-auto">
                      <img
                        src={sized(src, 'card')}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="h-40 w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04] md:h-64"
                      />
                    </div>
                  )
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Tenants ─────────────────────────────────────────────── */}
      {d?.tenants?.length > 0 && (
        <section data-band="light" className="border-y border-[var(--color-line)] bg-base px-gutter py-section md:py-20">
          <div className="mx-auto max-w-[1560px]">
            <div className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_18px_50px_-38px_rgba(0,0,0,.55)]">
              <div className="grid grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {d.tenants.map((logo, i) => (
                  <div
                    key={i}
                    className="group flex aspect-[1.7] items-center justify-center border-b border-r border-black/10 p-2 transition-colors md:p-5 duration-300 hover:bg-prime-soft"
                  >
                    <img
                      src={logo}
                      alt={imageAlt(property, logo)}
                      loading="lazy"
                      decoding="async"
                      className="max-h-[58%] max-w-[78%] object-contain transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ── Neighborhoods + map ──────────────────────────────── */}
      {d?.neighborhoods?.items?.length > 0 && (
        <section data-band="light" className="border-t border-line bg-surface-alt px-gutter py-section md:py-28">
          <div className="mx-auto max-w-[1560px]">
            <SectionTag>{t.neighborhoodsLabel}</SectionTag>
            <h2 className="mt-3 font-display text-[1.6rem] font-bold leading-[1.12] tracking-[-0.02em] text-content md:mt-6 md:text-[3rem] md:leading-[1.1]">
              {d.neighborhoods.heading || t.neighborhoodsHeading}
            </h2>
            {d.neighborhoods.intro && (
              <ReadMore lines={3} className="mt-3 max-w-[68ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-6 md:leading-[1.7]">
                <Prose text={d.neighborhoods.intro} />
              </ReadMore>
            )}

            <div className="mt-4 grid gap-4 md:mt-12 md:gap-10 lg:grid-cols-[1fr_1.2fr] lg:gap-16">
              {/* Accordion */}
              <div className="divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
                {d.neighborhoods.items.map((n, i) => {
                  const open = i === openArea
                  return (
                    <button
                      key={n.name}
                      type="button"
                      onClick={() => setOpenArea(open ? -1 : i)}
                      className="flex w-full flex-col items-start gap-1.5 py-3 text-left md:gap-2 md:py-5"
                    >
                      <span className="flex w-full items-center justify-between gap-4">
                        <span className="font-display text-[16px] font-bold text-content md:text-lg">{n.name}</span>
                        {/* accent, not the saffron this was: ember is gone from
                            the light system, and it is the only affordance
                            telling you the row opens. */}
                        <span
                          aria-hidden
                          className={`text-accent transition-transform duration-300 ${open ? 'rotate-45' : ''}`}
                        >
                          +
                        </span>
                      </span>
                      {open && n.note && (
                        <span className="max-w-[46ch] font-body text-[15px] leading-[1.7] text-content/70">
                          {n.note}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>

              {/* Map */}
              {/* Behind a button on a phone. An embedded map there is a third
                  of a screen that also takes the thumb: a swipe that starts on
                  it pans the map instead of moving the page. */}
              {d.neighborhoods.mapQuery && !mapOpen && (
                <button
                  type="button"
                  onClick={() => {
                    setMapOpen(true)
                    layoutChanged()
                  }}
                  className="inline-flex min-h-11 w-full items-center justify-center rounded-full border border-content/20 px-5 font-body text-[14px] font-bold text-content transition-colors duration-200 hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:hidden"
                >
                  Show map
                </button>
              )}
              {d.neighborhoods.mapQuery && (
                <div className={`h-[260px] overflow-hidden rounded-2xl border border-[var(--color-line)] md:h-[380px] ${mapOpen ? '' : 'max-md:hidden'}`}>
                  <MapEmbed
                    title="Location map"
                    query={d.neighborhoods.mapQuery}
                    // Google serves a light map and there is no way to ask it for
                    // a dark one, so the inversion is how this used to match a
                    // dark section. Desaturated only on the light ground, where
                    // the map is already the right value, and inverted just in
                    // dark mode — a white rectangle there would be the brightest
                    // thing on the page.
                    className="h-full w-full grayscale dark:invert-[0.92]"
                  />
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── Videos ───────────────────────────────────────────── */}
      {d?.videos?.length > 0 && (
        <section id="video" data-band="light" className="scroll-mt-24 bg-base px-gutter py-section md:py-28">
          <div className="mx-auto max-w-[1560px]">
            <SectionTag>{t.videosLabel}</SectionTag>
            <h2 className="mt-3 font-display text-[1.6rem] font-bold leading-[1.12] tracking-[-0.02em] text-content md:mt-6 md:text-[3rem] md:leading-[1.1]">
              {d.videosHeading || t.videosHeading}
            </h2>
            <div className="-mx-gutter mt-4 flex snap-x scroll-px-gutter gap-3 overflow-x-auto px-gutter md:mx-0 md:mt-12 md:grid md:grid-cols-2 md:gap-5 md:overflow-visible md:px-0">
              {d.videos.map(
                (v, i) =>
                  v.url && (
                    <div
                      key={i}
                      className="relative aspect-video w-[78vw] shrink-0 snap-start overflow-hidden rounded-2xl border border-[var(--color-line)] bg-surface-alt only:w-full md:w-auto"
                    >
                      {/* A different photograph behind each, so two posters
                          side by side don't read as the same video twice. */}
                      <VideoFacade
                        url={v.url}
                        title={v.title || `${property.name} video ${i + 1}`}
                        poster={v.poster || posters[i * 7] || gallery[i] || property.image}
                      />
                    </div>
                  )
              )}
            </div>
          </div>
        </section>
      )}

      {/* ── FAQ ──────────────────────────────────────────────────
          `<details>` rather than the button accordion Neighborhoods uses:
          every answer stays in the document while closed, because the
          FAQPage markup in usePropertyHead is built from this same list and
          must describe text a visitor (and a crawler) can actually find. */}
      {faqs.length > 0 && (
        <section id="faq" data-band="light" className="scroll-mt-24 bg-base px-gutter py-section md:py-28 max-md:[#video+&]:pt-0">
          <div className="mx-auto grid max-w-[1560px] gap-4 md:gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.25fr)] lg:gap-16">
            <div>
              <SectionTag>{t.faqLabel}</SectionTag>
              <h2 className="mt-3 max-w-[20ch] text-balance md:mt-6 font-display font-bold leading-[1.08] tracking-[-0.02em] text-content text-[1.6rem] md:[font-size:clamp(1.9rem,3.4vw,3rem)]">
                {d.faqHeading || t.faqHeading.replace('{name}', property.name)}
              </h2>
            </div>
            <div className="divide-y divide-[var(--color-line)] border-y border-[var(--color-line)]">
              {faqs.map((f) => (
                <details key={f.question} className="group py-3 md:py-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                    <h3 className="font-display text-[16px] font-bold leading-snug text-content md:text-lg md:leading-7">{f.question}</h3>
                    <span aria-hidden className="text-accent transition-transform duration-300 group-open:rotate-45">
                      +
                    </span>
                  </summary>
                  <p className="mt-3 max-w-[62ch] font-body text-[15px] leading-[1.7] text-content/70">{f.answer}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Property highlights */}
      {d?.highlights?.heading && (
        <section id="spaces" data-band="light" className="scroll-mt-24 bg-surface-alt px-gutter py-section md:pb-10 md:pt-20">
          <div className="mx-auto grid max-w-[1560px] gap-5 md:gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="show"
              viewport={inViewOnce}
            >
              <motion.div variants={rise} className="flex items-center gap-4">
                <span aria-hidden className="h-px w-10 shrink-0 bg-accent" />
                <span className="font-body text-[13px] font-bold uppercase tracking-[0.22em] text-content/70">
                  {t.highlightsEyebrow}
                </span>
              </motion.div>
              <motion.h2
                variants={rise}
                className="mt-3 font-display font-bold leading-[1.08] tracking-[-0.02em] text-content text-[1.6rem] md:[font-size:clamp(1.9rem,3.4vw,3rem)] md:mt-6"
              >
                {d.highlights.heading}
              </motion.h2>
              <motion.div
                variants={rise}
                // 48ch left the paragraph stopping at ~60% of its column on a
                // wide screen; from lg the column is wide enough to carry more.
                className="mt-3 max-w-[48ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-6 md:leading-[1.7] lg:max-w-[72ch]"
              >
                <ReadMore lines={4}>
                  <Prose text={d.highlights.body} />
                </ReadMore>
              </motion.div>
              {d.highlights.bigStats?.length > 0 && (
                <motion.div variants={rise} className="mt-4 flex flex-wrap gap-x-8 gap-y-4 md:mt-10 md:gap-12">
                  {d.highlights.bigStats.map((s, i) => (
                    <div key={`${s.label ?? ''}-${i}`} className="flex flex-col gap-1.5">
                      <CountUp
                        value={s.value}
                        className="numeral text-[1.6rem] leading-none text-content md:text-[2.4rem]"
                      />
                      <span className="font-body text-[11px] font-bold uppercase tracking-[0.16em] text-accent">
                        {s.label}
                      </span>
                    </div>
                  ))}
                </motion.div>
              )}
            </motion.div>

            <HighlightCards cards={d.highlights.cards} />
          </div>
        </section>
      )}

      {/* ── Resources ────────────────────────────────────────────
          Last of the content sections, immediately before the footer's
          enquiry panel. These are the take-aways — flyers, the Crexi and
          LoopNet listings — and they belong at the end, once the page has
          made its case. Opening the page on them sent a visitor off-site
          before they had seen the property. */}
      <ResourceSection property={property} label={t.resourcesLabel} heading={t.resourcesHeading} />

      {/* ── Related listings ("More at Rio Ranch") ───────────────
          Sibling pages of one development that are not phases of each other.
          The label is an eyebrow, not a heading: the strip is a way out, not
          a section of this page's argument. */}
      {d?.related?.links?.some((link) => link?.href && link?.label) && (
        <section data-band="light" className="bg-base px-gutter py-section md:py-16">
          <div className="mx-auto max-w-[1560px]">
            <SectionTag>{d.related.label || 'More from this development'}</SectionTag>
            <ul className="mt-4 grid grid-cols-1 gap-2 md:mt-8 md:gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {d.related.links
                .filter((link) => link?.href && link?.label)
                .map((link) => (
                  <li key={link.href}>
                    <Link
                      to={link.href}
                      className="group flex h-full items-center justify-between gap-4 rounded-panel bg-surface px-5 py-3.5 ring-1 md:p-5 ring-inset ring-line transition-[box-shadow,translate,--tw-ring-color] duration-300 ease-brand hover:-translate-y-0.5 hover:ring-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
                    >
                      <span className="min-w-0">
                        <span className="block font-display text-lg font-bold tracking-[-0.01em] text-content transition-colors duration-300 group-hover:text-accent">
                          {link.label}
                        </span>
                        {link.note && (
                          <span className="mt-1 block font-body text-[14px] leading-snug text-content/70">{link.note}</span>
                        )}
                      </span>
                      <span aria-hidden className="text-accent transition-transform duration-300 group-hover:translate-x-1">
                        →
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
          </div>
        </section>
      )}
    </div>
  )
}
