import { useRef } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { useGSAP } from '@gsap/react'
import { MapPin } from '@phosphor-icons/react'
import PropertyPlaceholder from './PropertyPlaceholder'
import SocialIcon from './SocialIcon'
import ArrowRight from './ArrowRight'
import { imageAlt, sized, srcSetFor } from '../lib/images'
import { useProperties } from '../context/ContentContext'
import { phaseSiblings, phaseTrail } from '../lib/phases'
import { coverImage } from '../lib/covers'
import { availabilityLabel, isComingSoon } from '../lib/propertyStatus'

export default function PropertyHero({ property, soldPct, onEnquire }) {
  const scope = useRef(null)
  const image = useRef(null)
  const properties = useProperties()
  const phases = phaseSiblings(properties, property)
  // A later phase adds its development as a crumb and ends on "Phase II";
  // the H1 below keeps the bare development name on every phase.
  const trail = phaseTrail(properties, property)

  useGSAP(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const isSharedTransition = document.documentElement.classList.contains('property-route-transition')
    const timeline = gsap.timeline({
      delay: isSharedTransition ? 0.78 : 0,
      defaults: { ease: 'brand' },
    })
    // The phase switch, tagline and socials only render when the property has
    // them, and the photograph only once it has a cover — GSAP warns on every
    // missing target, so each step is skipped rather than aimed at nothing.
    const step = (selector, vars, position) => {
      if (scope.current?.querySelector(selector)) timeline.from(selector, vars, position)
    }
    step('[data-property-kicker]', { y: 20, opacity: 0, duration: 0.65 })
    step('[data-property-title] span', { yPercent: 110, opacity: 0, duration: 0.9, stagger: 0.06 }, '-=0.35')
    step('[data-property-phases]', { y: 18, opacity: 0, duration: 0.6 }, '-=0.45')
    step('[data-property-copy]', { y: 28, opacity: 0, duration: 0.75 }, '-=0.4')
    step('[data-property-actions]', { y: 20, opacity: 0, duration: 0.65 }, '-=0.45')
    step('[data-property-socials]', { y: 16, opacity: 0, duration: 0.6 }, '-=0.4')

    if (!image.current) return

    if (!isSharedTransition) {
      timeline.from(image.current, { scale: 1.08, opacity: 0, duration: 1.25 }, 0.1)
    }

    // `fromTo`, and the travel runs up to zero rather than down from it. The
    // photograph is 112% of the frame and hangs from its top edge, so the 12%
    // of slack it has to drift into is all below — translating it *down* 8%
    // walked its top edge into the frame and opened a band of bare `void`
    // across the head of the hero, under the navbar, for the whole scroll.
    // Starting at -8% and settling at 0 spends the same slack in the direction
    // the frame actually has it, and the image covers at both ends.
    gsap.fromTo(
      image.current,
      { yPercent: -8 },
      {
        yPercent: 0,
        ease: 'none',
        scrollTrigger: { trigger: scope.current, start: 'top top', end: 'bottom top', scrub: true },
      }
    )
  }, { scope })

  const words = property.name.split(/\s+/)
  const availability = availabilityLabel(property)
  const comingSoon = isComingSoon(property)

  return (
    <section ref={scope} data-property-hero={property.slug} className="relative overflow-hidden bg-void text-white md:min-h-[100svh]">
      {!coverImage(property, 'detailHero') && <PropertyPlaceholder variant="hero" />}
      {coverImage(property, 'detailHero') && (
        <div className="bleed-fill overflow-hidden">
          <img
            ref={image}
            src={sized(coverImage(property, 'detailHero'), 'full')}
            // Full-bleed, so the slot is the viewport at every breakpoint.
            srcSet={srcSetFor(coverImage(property, 'detailHero'), 'full')}
            sizes="100vw"
            style={{ viewTransitionName: `property-image-${property.slug}` }}
            alt={
              imageAlt(property, coverImage(property, 'detailHero')) ||
              property.detail?.seo?.heroAlt ||
              `${property.name} property exterior`
            }
            fetchPriority="high"
            className="h-[112%] w-full object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(12,21,27,0.94)_0%,rgba(12,21,27,0.74)_38%,rgba(12,21,27,0.18)_72%,rgba(12,21,27,0.34)_100%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(12,21,27,0.82)_0%,transparent_46%)]" />
          {/* Top scrim for the breadcrumb, kicker and navbar. Neither scrim
              above reaches the sky at the head of the frame, and on a phone
              the horizontal one has faded out a few words into the line —
              the address sat white-on-pale-grey. Deeper below md, where the
              tall crop puts far more sky behind the text. */}
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,21,27,0.78)_0%,rgba(12,21,27,0.5)_34%,transparent_62%)] md:bg-[linear-gradient(180deg,rgba(12,21,27,0.62)_0%,transparent_32%)]" />
        </div>
      )}

      <div className="relative mx-auto flex min-h-[80svh] max-w-[1560px] flex-col px-gutter pb-5 pt-20 md:min-h-[100svh] md:pb-10 md:pt-36">
        {/* Breadcrumb trail, mirrored by the BreadcrumbList in
            usePropertyHead. It replaces the old "← All properties" link,
            which the middle crumb still is. */}
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-x-2.5 font-body text-[12px] font-bold uppercase tracking-[0.16em] text-white/70">
            {[
              ['Home', '/'],
              ['Properties', '/properties'],
              ...(trail ? [[trail.parent.name, `/properties/${trail.parent.slug}`]] : []),
            ].map(([label, href], index) => (
              // One line on a phone: the development a phase belongs to is in
              // the title and the phase switch below.
              <li key={href} className={`flex items-center gap-2.5 ${index > 1 ? 'max-md:hidden' : ''}`}>
                <Link to={href} className="inline-flex min-h-11 items-center transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                  {label}
                </Link>
                <span aria-hidden className={`text-white/40 ${index > 0 ? 'max-md:hidden' : ''}`}>›</span>
              </li>
            ))}
            <li aria-current="page" className="text-white max-md:hidden">{trail ? trail.label : property.name}</li>
          </ol>
        </nav>

        <div className="mt-auto grid items-end gap-5 pt-24 md:gap-12 md:pb-7 md:pt-0 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-20">
          <div>
            <p data-property-kicker className="font-body text-[12px] font-bold uppercase tracking-[0.2em] text-white/65 max-md:hidden">
              {/* `detail.kicker` when the line needs to say more than the
                  category, which also drives the listing filters and so
                  can't simply be renamed. */}
              {property.detail?.kicker || [property.category, property.address].filter(Boolean).join(' · ')}
            </p>
            <h1
              data-property-title
              style={{ viewTransitionName: `property-title-${property.slug}` }}
              className="max-w-[14ch] text-balance font-display font-bold leading-[0.9] md:mt-5 tracking-[-0.055em] [font-size:clamp(2.35rem,11vw,7rem)]"
            >
              {/* The space between words is a real one, not only the margin:
                  without it the heading's text — what crawlers and screen
                  readers get — was "CentroPlaza". It trails inside the
                  inline-block, where it collapses and costs no width. */}
              {words.map((word, index) => <span key={`${word}-${index}`} className="mr-[0.2em] -mb-[0.16em] inline-block overflow-hidden pb-[0.16em] align-top"><span className="inline-block">{word}</span>{index < words.length - 1 ? ' ' : ''}</span>)}
            </h1>
            {/* The address on its own line on a phone. From `md` it is part of
                the line above the title. */}
            {property.address && (
              <p data-property-kicker className="mt-3 flex items-start gap-2 text-balance font-body text-[16px] font-bold leading-snug text-white md:hidden">
                <MapPin aria-hidden weight="fill" className="mt-px size-5 shrink-0 text-saffron" />
                {property.address}
              </p>
            )}
            {/* Phase switch. Sits directly under the title because it belongs
                to it — these are two records describing one development, and
                the control reads as part of the name rather than as another
                navigation item competing with Enquire below.

                The current phase is a span, not a link: it is the page you are
                already on, so it carries `aria-current` and nothing to click. */}
            {phases.length > 0 && (
              <nav
                data-property-phases
                aria-label="Development phase"
                className="mt-4 inline-flex items-center gap-1 rounded-full md:mt-6 border border-white/20 bg-white/8 p-1 backdrop-blur-md"
              >
                {phases.map((phase) =>
                  phase.isCurrent ? (
                    <span
                      key={phase.slug}
                      aria-current="page"
                      className="rounded-full bg-white px-4 py-2 font-body text-[12px] font-bold uppercase tracking-[0.12em] text-charcoal"
                    >
                      {phase.label}
                    </span>
                  ) : (
                    <Link
                      key={phase.slug}
                      to={`/properties/${phase.slug}`}
                      className="rounded-full px-4 py-2 font-body text-[12px] font-bold uppercase tracking-[0.12em] text-white/70 transition-colors duration-300 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      {phase.label}
                    </Link>
                  )
                )}
              </nav>
            )}

            {/* On a phone the overview's heading, one swipe down, says the same
                thing. A page with no overview keeps the line here. */}
            {property.detail?.tagline && <p data-property-copy className={`mt-3 max-w-[44rem] text-pretty font-body text-[15px] leading-[1.55] text-white/72 md:mt-7 md:text-[18px] md:leading-[1.75] ${property.detail.overview?.heading ? 'max-md:hidden' : ''}`}>{property.detail.tagline}</p>}
            <div data-property-actions className="mt-5 flex flex-wrap items-center gap-3 md:mt-9 md:gap-4">
              <button type="button" onClick={onEnquire} className="primary-button-flood group inline-flex h-14 items-center gap-5 rounded-full bg-accent py-1.5 pl-7 pr-1.5 font-body text-[14px] font-bold uppercase tracking-[0.05em] text-white dark:text-void transition duration-300 hover:bg-prime-deep active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">
                Enquire
                <span className="grid size-11 place-items-center rounded-full bg-white text-charcoal"><ArrowRight className="size-4 -rotate-45 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" /></span>
              </button>
              {property.detail?.floorPlans?.buildings?.length > 0 && <a href="#floor-plans" className="inline-flex h-14 items-center rounded-full border border-white/45 bg-white/10 px-6 font-body text-[13px] font-bold uppercase tracking-[0.05em] text-white backdrop-blur-sm transition-colors duration-300 hover:border-white hover:bg-white hover:text-charcoal active:scale-[0.98] md:px-7 md:text-[14px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">{property.available > 0 ? 'View available plans' : 'View plans'}</a>}
              {!(property.detail?.floorPlans?.buildings?.length > 0) && property.detail?.lots?.rows?.length > 0 && <a href="#floor-plans" className="inline-flex h-14 items-center rounded-full border border-white/45 bg-white/10 px-6 font-body text-[13px] font-bold uppercase tracking-[0.05em] text-white backdrop-blur-sm transition-colors duration-300 hover:border-white hover:bg-white hover:text-charcoal active:scale-[0.98] md:px-7 md:text-[14px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"><span className="md:hidden">View lots</span><span className="max-md:hidden">View available lots</span></a>}
            </div>
          </div>

          {/* The panel sits over the brightest part of the hero — the
              horizontal scrim has fallen to 0.18 alpha by the time it reaches
              this column — so the building behind it is worth seeing rather
              than hiding.

              It used to be `bg-charcoal/58` cells behind `backdrop-blur-xl`,
              which is two opaque layers: the heavy blur destroyed the detail
              and the 58% fill then covered what was left, leaving a grey slab
              on a photograph. Now the fill is light enough to read the
              frontage through and the blur only takes the edge off the noise.

              What keeps the text legible is the shadow, not the fill. A drop
              shadow tracks the glyphs, so it buys contrast exactly where the
              letters are instead of dimming the whole photograph to protect
              them — and it holds up over a bright sky, which is the worst case
              this panel ever lands on. */}
          {/* Three across on a phone, a column only once it has a column to
              live in.

              This was `grid-cols-1` up to `sm`, which put the *tallest*
              arrangement on the *narrowest* screen: three stacked rows came to
              277px, 29% of the hero, and pushed the section past `100dvh` so
              the social row fell below the fold on a 390x844 phone. The three
              values are short — a count, a percentage, a number — so they sit
              side by side at 390px comfortably, and the card drops to ~70px.

              The single column returns at `lg`, where the parent hands it a
              21rem sidebar beside the headline and a tall card is the right
              shape for the space rather than an accident of the breakpoint. */}
          <aside className={`grid grid-cols-3 gap-px overflow-hidden rounded-2xl border border-white/25 bg-white/20 shadow-[0_24px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur-[3px] lg:grid-cols-1 ${
              // Room for "Coming soon" and "Fully reserved" on one line.
              comingSoon || !(property.available > 0) ? 'max-md:grid-cols-[1.4fr_1fr_1fr]' : ''
            }`}>
            {[
              // The count alone on a phone, where the cell is too narrow to
              // say "available" twice.
              ['Availability', availability, !comingSoon && property.available > 0 && ['Available', property.available]],
              ['Reserved', comingSoon ? '—' : `${soldPct}%`],
              ['Total', property.buildings || '—'],
            ].map(([label, value, short]) => (
              <div
                key={label}
                className="bg-charcoal/26 px-3 py-2.5 md:px-6 md:py-5 [text-shadow:0_1px_3px_rgba(12,21,27,0.95),0_2px_16px_rgba(12,21,27,0.75)]"
              >
                {/* Raised from white/48: the ground under it is a photograph
                    now, not a near-solid panel, and 48% disappeared into it. */}
                <p className="font-body text-[10px] font-bold uppercase tracking-[0.12em] text-white/75 md:tracking-[0.18em]"><Swap short={short && short[0]}>{label}</Swap></p>
                {/* `tabular-nums` so 87% and 54 sit on the same rhythm as the
                    figures beside them and nothing shifts as they change. */}
                <p className="mt-1.5 font-display text-[15px] font-bold tabular-nums tracking-[-0.02em] text-white md:mt-2 md:text-xl">
                  <Swap short={short && short[1]}>{value}</Swap>
                </p>
              </div>
            ))}
          </aside>
        </div>

        {/* Bottom edge rather than the top corner. The hero's horizontal scrim
            fades to 0.18 alpha on the right, so icons parked up there sit on
            bare sky and lose their outline against a bright image; the vertical
            scrim holds 0.82 across the whole bottom, which is dark under any
            photograph an admin uploads. The hairline is what makes it read as
            the close of the hero instead of chrome that happened to land. */}
        {property.detail?.socials?.some((social) => social.url) && (
          <div
            data-property-socials
            className="flex items-center gap-2.5 pt-4 md:border-t md:border-white/14 md:pt-6"
          >
            {property.detail.socials.map((social, index) => social.url && (
              <a key={index} href={social.url} target="_blank" rel="noreferrer" aria-label={social.platform} className="grid size-11 place-items-center rounded-full border border-white/25 bg-white/5 text-white/75 backdrop-blur-md transition duration-300 hover:border-white/60 hover:bg-white/12 hover:text-white active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                <SocialIcon platform={social.platform} className="size-4" />
              </a>
            ))}
          </div>
        )}
      </div>
    </section>
  )
}

/** The same text everywhere, unless a phone has a shorter one. */
function Swap({ short, children }) {
  if (!short) return children
  return (
    <>
      <span className="md:hidden">{short}</span>
      <span className="max-md:hidden">{children}</span>
    </>
  )
}
