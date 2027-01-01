import PropertyPlaceholder from './PropertyPlaceholder'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { dealCards } from '../lib/reveal'
import { attachTilt } from '../lib/tilt'
import { useSection, useListings } from '../context/ContentContext'
import { sized, srcSetFor } from '../lib/images'
import { renderEmphasis } from '../lib/emphasis'
import ActionButton from './ActionButton'
import ArrowRight from './ArrowRight'
import BrochureRequestModal from './BrochureRequestModal'
import { coverImage } from '../lib/covers'

gsap.registerPlugin(ScrollTrigger)

// The cards are half a screen each, so the teaser stays short — a homepage
// section that runs past three of these stops reading as a teaser and starts
// being the index.
const TEASER_COUNT = 3

function DownloadIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-3.5 shrink-0"
    >
      <path d="M12 4v11m0 0 4-4m-4 4-4-4M5 19h14" />
    </svg>
  )
}

/**
 * The three facts a card can state without opening the property.
 *
 * Assembled from what the CMS already holds rather than from new fields:
 * `buildings` is the unit count, and the first two of the property's own
 * overview statistics are whatever that development leads with — square
 * footage, year, acreage. So a card says three true things about *that*
 * property instead of three fields someone had to fill in identically for all
 * of them.
 */
function chipsFor(p, unitsLabel) {
  const units = p.buildings ? { value: String(p.buildings), label: unitsLabel } : null
  // The same unit tokens the detail page fills in (PropertyDetailPage
  // `unitTokens`). Unfilled here, Centro's "{totalUnits}" stat printed raw.
  const tokens = (text) =>
    String(text ?? '')
      .replace('{totalUnits}', p.buildings ?? '')
      .replace('{availableUnits}', p.available ?? '')
      .replace('{reservedUnits}', p.sold ?? '')
  const stats = (p.detail?.overview?.stats ?? []).map((s) => ({
    value: tokens(s.value),
    label: tokens(s.label),
  }))

  // A property's own statistics often restate the unit count under a different
  // name — POW Lewisville carries "77 Total Units" next to a `buildings` of 77 —
  // and a card that says "77 units · 77 Total Units" reads as a rendering bug
  // rather than as two facts. Drop any stat whose figure the unit chip is
  // already showing.
  const rest = units ? stats.filter((s) => s.value !== units.value) : stats
  const all = [units, ...rest]
    .filter((c) => c && c.value && c.label)
    .filter((c) => !/\b(?:property|project)\s+size\b/i.test(c.label))

  // Fitted to one line rather than capped at a count. The chips are divided by
  // rules, and a rule is only a divider while it sits *between* two items — the
  // moment the row wraps, the first chip on the second line carries a vertical
  // stroke hanging off its left with nothing on the other side of it, which
  // reads as a rendering fault. The comp's own chips are three short pairs;
  // real CMS statistics are not ("185,238 SFT Project Size"), so the row takes
  // as many as fit and stops.
  const LINE_BUDGET = 34
  const fitted = []
  let left = LINE_BUDGET
  for (const c of all.slice(0, 3)) {
    const cost = c.value.length + c.label.length + 1
    if (fitted.length && cost > left) break
    fitted.push(c)
    left -= cost
  }
  return fitted
}

export default function Properties() {
  const { heading, unitsLabel, viewLabel, brochureLabel } = useSection('properties_home')
  const properties = useListings().slice(0, TEASER_COUNT)
  const scope = useRef(null)
  const navigate = useNavigate()
  const [brochureProperty, setBrochureProperty] = useState(null)

  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const deal = dealCards(scope.current?.querySelectorAll('[data-card]'))
      return () => deal?.kill()
    },
    // Keyed to the card count, and that is what makes this animation exist at
    // all. The properties arrive from the CMS after mount, so on the first pass
    // there are no `[data-card]` elements and the component has in fact returned
    // null — GSAP logged "target not found", built a tween over nothing, and
    // never ran again. The failure was silent in exactly the way a missing
    // entrance always is: the content is all there, it just never moved.
    { scope, dependencies: [properties.length], revertOnUpdate: true }
  )

  // Each card leans toward the pointer and its photograph slides the other
  // way (lib/tilt). Keyed to the count because the cards arrive from the CMS.
  useEffect(() => {
    const cards = scope.current?.querySelectorAll('[data-card]') ?? []
    const detach = Array.from(cards, (card) => attachTilt(card, { photo: 'img[data-unveil]' }))
    return () => detach.forEach((off) => off())
  }, [properties.length])

  if (properties.length === 0) return null

  return (
    <section
      data-section-reveal="off"
      id="properties"
      data-band="light"
      ref={scope}
      aria-labelledby="properties-heading"
      className="bg-base px-gutter py-3 text-content md:py-6"
    >
      <div className="mx-auto mb-2 max-w-[1560px] pt-3 text-center md:mb-12 md:pt-10">
        <h2 id="properties-heading" className="text-balance font-display text-[1.6rem] md:text-[clamp(1.75rem,3.1vw,2.85rem)] font-bold leading-[1.1] tracking-[-0.02em] text-content">
          {/* Same `*word*` convention the other homepage headings read, so this
              one can carry an emphasis without a field of its own — and text
              with no asterisks renders exactly as it did before. `text-ember`
              rather than the helper's italic accent default, because that is
              what FeaturedProperty, Gallery and SectionIntro already use: the
              highlighted word on this page is Deep Saffron, not blue. */}
          {renderEmphasis(heading || 'Our *properties*.', 'text-ember')}
        </h2>
      </div>
      <div className="-mx-gutter flex max-w-[1560px] snap-x snap-mandatory gap-3 overflow-x-auto md:gap-6 overscroll-x-contain px-gutter py-3 scroll-px-gutter md:mx-auto md:flex-col md:overflow-visible md:px-0 md:py-0">
        {properties.map((p, i) => {
          // Alternating sides. Set on the *image* rather than by reversing the
          // row, so the DOM order stays photo-then-detail on every card — which
          // is the order it collapses to on a phone, and the order a screen
          // reader hears regardless of what the grid is doing.
          const flip = i % 2 === 1
          const chips = chipsFor(p, unitsLabel)
          const href = `/properties/${p.slug}`
          const open = (e) => {
            e.preventDefault()
            navigate(href)
          }

          return (
            <article
              key={p.slug}
              data-card
              // The accent hairline is the resting state, not a hover: these
              // are the page's primary content and the border is what separates
              // a card from the page ground behind it, which is nearly the same
              // colour.
              className="group relative flex min-w-0 flex-col basis-[85%] shrink-0 snap-start overflow-hidden rounded-panel md:basis-auto border border-accent/45 bg-surface transition-[border-color,box-shadow,translate] duration-500 ease-brand hover:-translate-y-0.5 hover:border-accent/75 motion-reduce:translate-none hover:shadow-[0_36px_80px_-52px_rgba(0,0,0,0.85)] focus-within:border-accent/75"
            >
              {/* A block in the flow on a phone, lifted out of it from `md` up.
                  That switch is what lets one element be a stacked banner at
                  one size and a bled-in backdrop at another: absolute here
                  would leave the card with no height on mobile, and static
                  there would push the detail panel below the photograph
                  instead of onto it. */}
              <div
                // A ratio rather than `h-56`, because the stacked card is the
                // one layout whose width is not fixed. A height in rem holds
                // while the card grows from 327px on a phone to 672 on a
                // tablet, so the same photograph goes from a 4:3 frame to a
                // 2.3:1 letterbox on the way — the crop tightens exactly as
                // the screen gets *more* room for it. From `lg` the frame is
                // bled in behind the copy and takes its height from the card,
                // so the ratio steps aside there.
                className={`relative aspect-[16/10] shrink-0 overflow-hidden bg-surface-alt lg:absolute lg:inset-y-0 lg:aspect-auto lg:h-full lg:w-[68%] ${
                  flip ? 'lg:right-0 card-photo-fade-flip' : 'lg:left-0 card-photo-fade'
                }`}
              >
                {coverImage(p, 'homeTeaser') ? (
                  <img
                    src={sized(coverImage(p, 'homeTeaser'), 'card')}
                    // Empty on purpose: the card's <h3> names the property, and
                    // a second copy of the name here is noise to a screen reader.
                    alt=""
                    // Tracks the frame's own class list above: full width while
                    // the card is stacked, `lg:w-[68%]` of it once the photo is
                    // bled in behind the copy.
                    srcSet={srcSetFor(coverImage(p, 'homeTeaser'), 'card')}
                    sizes="(min-width: 1024px) 68vw, 100vw"
                    loading="lazy"
                    decoding="async"
                    data-unveil
                    className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.04]"
                  />
                ) : (
                  <PropertyPlaceholder />
                )}
                {/* The stacked card's answer to `card-photo-fade`, turned a
                    quarter: from `lg` the photograph dissolves sideways into
                    the panel beside it, and below that it dissolves downward
                    into the panel underneath. Without it the two meet on a
                    hard horizontal seam and the card reads as a picture with
                    a black box stuck to it rather than as one object. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-surface via-surface/70 to-transparent lg:hidden"
                />
              </div>

              {/* 38%, starting at 62% — exactly where the photograph ends, with
                  no overlap at all. `relative` lifts it over the absolute
                  photograph from `md` up.

                  The two used to overlap by six points, on the theory that the
                  mask had already gone transparent by then. It had not, quite:
                  the last stretch of a fade still carries a few percent of
                  image, and on these photographs that stretch is bright sky, so
                  the panel's first line sat on a lilac smear. The dissolve now
                  finishes around 61% of the card and the panel starts at 62%.

                  The min-height is what actually sets the card's proportion:
                  the panel holds four short blocks and would collapse to about
                  a fifth of the card's width in height, which is a letterbox,
                  not a card. 23rem puts a 1240px card at ~368 tall — the comp
                  measures 354 on a 1196 card, so the same 0.30 ratio. */}
              <div
                className={`relative flex min-w-0 flex-1 flex-col justify-end gap-2.5 md:justify-center p-4 sm:gap-5 sm:p-8 lg:min-h-[23rem] lg:w-[32%] lg:p-8 ${
                  flip ? 'lg:mr-auto' : 'lg:ml-auto'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <h3 className="font-display text-[1.25rem] md:text-[clamp(1.4rem,2.1vw,1.95rem)] font-bold leading-[1.1] tracking-[-0.02em] text-content">
                      {/* The stretched link. One clickable region covering the
                          whole card, anchored on the name so the accessible
                          name is the property rather than "view property". The
                          buttons below sit above it on z-index. */}
                      <a
                        href={href}
                        onClick={open}
                        className="outline-none after:absolute after:inset-0 after:rounded-frame focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
                      >
                        {p.name}
                      </a>
                    </h3>
                    {p.address && (
                      <p className="mt-1 font-body text-[13px] italic leading-normal md:mt-2 md:leading-relaxed text-content/60 sm:text-content/60">
                        {p.address}
                      </p>
                    )}
                  </div>

                  {/* Decorative twin of the stretched link above — the whole
                      card already goes there, so this must not be a second tab
                      stop announcing the same destination. Solid rather than
                      outlined, as drawn, and on role tokens so it does not
                      become a white disc on a white card in the light theme. */}
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-full bg-invert text-invert-fg transition-colors duration-300 group-hover:bg-accent group-hover:text-white"
                  >
                    <ArrowRight className="size-4 -rotate-45" />
                  </span>
                </div>

                {/* Divided by rules rather than boxed into pills. Three bordered
                    chips read as three tappable things; these are facts, and the
                    comp sets them as one line of figures with hairlines between.
                    The divider hangs off each item after the first, so it cannot
                    end up trailing the last one. */}
                {chips.length > 0 && (
                  <ul
                    // Two settings of the same three facts, and the difference
                    // between them is now only the alignment.
                    //
                    // From `sm` it is the comp's: one line of figures with
                    // hairlines between them. Below that the phone comp draws
                    // the same row centred — no surrounding box. The rounded
                    // card and tinted fill this carried made the strip a second
                    // object sitting inside the card; the rules alone separate
                    // three facts perfectly well, and on a card whose whole
                    // surface is a tap target a bordered panel inside it reads
                    // as something else to press.
                    //
                    // `auto-cols-fr` stays, and it is load-bearing rather than
                    // cosmetic: the line is 287px wide and `chipsFor`'s budget
                    // was fitted to a 470px panel, so the row sits one long CMS
                    // label away from wrapping — and a wrap is what the divider
                    // cannot survive, since the first item on the second line
                    // would carry a rule with nothing on the other side of it.
                    // Three equal columns cannot wrap at any label length; a
                    // long label wraps inside its own column instead.
                    className="grid auto-cols-fr grid-flow-col text-center font-body text-[13px] text-content/70 sm:flex sm:flex-wrap sm:items-center sm:gap-y-3 sm:text-left sm:text-[14px]"
                  >
                    {chips.map((c, ci) => (
                      <li
                        key={c.label}
                        // Vertical padding on every item, not just the divided
                        // ones, so the rules run taller than the text the way
                        // the comp draws them and every item keeps the same
                        // baseline.
                        className={`px-2 py-2 sm:px-0 sm:py-1.5 ${
                          ci === 0 ? '' : 'border-l border-content/20 sm:ml-4 sm:pl-4'
                        }`}
                      >
                        {/* One line — "10 units", as drawn — rather than the
                            figure stacked over its name. Left inline at both
                            sizes: the seeded labels are short pairs, and a long
                            one ("185,238 SFT Project Size") wraps after the
                            numeral inside its own column, which is where the
                            stack was sending it anyway. */}
                        <span className="numeral font-bold text-content">{c.value}</span>{' '}
                        <span>{c.label}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {/* relative z-10 so these clear the stretched link's ::after
                    and stay independently clickable. */}
                {/* Gone below `sm`. The phone comp ends the card on the figures
                    and lets the card itself be the link — which it already is,
                    via the stretched anchor on the name above, with the arrow
                    disc reading as the affordance. Two full-width buttons under
                    a photograph turned every card into a third of a screen of
                    chrome in a rail the reader is meant to swipe through.
                    `hidden`, not removed: the row is the drawn design from `sm`
                    up and the brochure modal is still reached from there.

                    The phone therefore has no brochure request on this page.
                    That is the design's call, not an oversight — this card is
                    its only entry point anywhere on the site. */}
                <div className="relative z-10 mt-1 hidden gap-2.5 sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                  <ActionButton href={href} onClick={open}>
                    {viewLabel}
                  </ActionButton>

                  <ActionButton as="button" type="button" tone="invert" onClick={() => setBrochureProperty(p)}>
                    {brochureLabel}
                    <DownloadIcon />
                  </ActionButton>
                </div>
              </div>
            </article>
          )
        })}
      </div>

      {brochureProperty && (
        <BrochureRequestModal property={brochureProperty} onClose={() => setBrochureProperty(null)} />
      )}
    </section>
  )
}
