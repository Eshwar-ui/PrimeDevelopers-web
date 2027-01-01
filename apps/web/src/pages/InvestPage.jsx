import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { usePropertiesLoaded, useSection } from '../context/ContentContext'
import QuoteForm from '../components/QuoteForm'
import Testimonials from '../components/Testimonials'
import { useCapListings, useCapListingsSection, CapListingGrid } from '../components/CapListings'
import ReadMore from '../components/ReadMore'
import CapCalculator from '../components/CapCalculator'
import DataPending from '../components/DataPending'
import { lenis } from '../hooks/useSmoothScroll'
import { scrollToElement } from '../lib/scrollToElement'
import { sized } from '../lib/images'
import { calculatorSettings, canRunNumbers, capDealName as dealName, capScenarioContext } from '../lib/capCalculator'
import { capStatus } from '../lib/capListings'

const wholeDollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })

/**
 * Which CAP deal the calculator runs. A native select: seventeen options is a
 * list, and the platform's own picker is the one that works with a thumb, a
 * screen reader and the keyboard without any of it being rebuilt here.
 */
function DealPicker({ listings, value, onChange }) {
  const selected = listings.find((l) => l.slug === value)
  return (
    <div>
      <label htmlFor="invest-calculator-deal" className="font-body text-[11px] font-bold uppercase tracking-[0.15em] text-content/55">
        CAP deal
      </label>
      <div className="relative mt-2.5">
        <select
          id="invest-calculator-deal"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="min-h-12 w-full appearance-none rounded-2xl border border-line bg-surface py-3 pl-4 pr-11 font-display text-[16px] font-semibold sm:text-[15px] text-content transition-colors duration-200 hover:border-content/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {listings.map((l) => (
            <option key={l.slug} value={l.slug}>
              {dealName(l)}
              {l.status === 'under-contract' ? ` (${capStatus(l.status).label.toLowerCase()})` : ''}
            </option>
          ))}
        </select>
        <span aria-hidden className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-content/50">
          ▾
        </span>
      </div>
      {selected && (
        <p className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 font-body text-[13px] text-content/60">
          <span className="tabular-nums">
            {wholeDollars.format(selected.price)} · {wholeDollars.format(selected.rent)} rent a year
          </span>
          <Link
            to={`/cap-properties/${selected.slug}`}
            className="font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            View deal →
          </Link>
        </p>
      )}
    </div>
  )
}

gsap.registerPlugin(ScrollTrigger)

const TRACKS = [
  { id: 'planning-phase', label: 'Track one', name: 'Planning-phase equity', tone: 'accent' },
  { id: 'property-cap', label: 'Track two', name: 'Property CAP / NNN', tone: 'ember' },
]

const TONE = {
  accent: { bar: 'bg-accent', text: 'text-accent', selected: 'border-accent bg-accent/10 text-accent' },
  ember: { bar: 'bg-ember', text: 'text-ember', selected: 'border-ember bg-ember/15 text-ember' },
}

const INVESTOR_TYPE_OPTIONS = [
  { value: 'individual', label: 'Individual' },
  { value: 'entity', label: 'Entity' },
]

const ACCREDITATION_OPTIONS = [
  { value: 'accredited', label: 'Accredited investor' },
  { value: 'not-accredited', label: 'Not currently accredited' },
  { value: 'unsure', label: 'Not sure' },
]

/** The track's own facts, presented as a plain list rather than a bordered card. */
function TrackFacts({ rows }) {
  if (rows.length === 0) return null
  return (
    <dl className="grid gap-x-10 gap-y-2.5 border-t border-line pt-4 sm:grid-cols-2 md:gap-y-6 md:pt-8">
      {rows.map(([label, value]) => (
        <div key={label} className="flex flex-col gap-0.5 md:gap-1.5">
          <dt className="font-body text-[11px] font-bold uppercase tracking-[0.14em] text-content/60">{label}</dt>
          <dd className="font-body text-[15px] leading-normal text-content md:leading-relaxed">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

export default function InvestPage() {
  const page = useSection('invest_page')
  const scope = useRef(null)
  const [track, setTrack] = useState('')
  const { hash } = useLocation()
  const [searchParams] = useSearchParams()
  // `?deal=<slug>` is what a CAP deal card's "Run the numbers" links with.
  const dealParam = searchParams.get('deal') ?? ''

  // A cross-route hash does not scroll on its own: the browser resolves the
  // fragment while React Router is still mounting this page, so by the time the
  // target element exists nobody is looking for it any more. `#property-cap`
  // is what the properties page's "Show more" points at, and `#inquire` has
  // been reachable-but-inert the same way.
  //
  // rAF rather than an effect body alone — the section has to be laid out
  // before its offset means anything. Lenis owns the scroll position when it
  // has mounted; `scrollIntoView` covers the routes where it has not.
  useEffect(() => {
    // #calculator has its own effect below: it only exists once the deals have loaded.
    if (!hash || hash === '#calculator') return
    const id = hash.slice(1)
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id)
      if (!target) return
      if (lenis.current) lenis.current.scrollTo(target, { offset: -90 })
      else target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [hash])

  const planningRows = [
    ['Entry cost', page.planningPhase?.entryCost],
    ['Timeline', page.planningPhase?.timeline],
    ['Risk profile', page.planningPhase?.riskProfile],
  ].filter(([, value]) => value)

  const capRows = [
    ['Typical cap rate', page.propertyCap?.capRateRange],
    ['Lease structure', page.propertyCap?.leaseStructure],
    ['Passive income', page.propertyCap?.passiveIncomeNote],
  ].filter(([, value]) => value)

  const capListings = useCapListings()

  // The calculator runs any deal a visitor could still buy into — the same
  // rule as the deal pages, so no deal is runnable here and not there.
  // Which those are depends on their units, so none until the units are in.
  const capSection = useCapListingsSection()
  const loaded = usePropertiesLoaded()
  const runnable = useMemo(() => {
    if (!loaded) return []
    const settings = calculatorSettings(capSection.calculator)
    return capListings.filter((l) => canRunNumbers(l, settings))
  }, [capListings, capSection, loaded])
  const [calcSlug, setCalcSlug] = useState(dealParam)
  const calcListing = runnable.find((l) => l.slug === calcSlug) ?? runnable[0] ?? null
  const calcReady = Boolean(calcListing)

  // What the visitor ran, for the inquiry form. Only once they have changed
  // the deal or a loan choice: attaching the opening defaults would tell
  // sales about a scenario nobody looked at.
  const [calcNumbers, setCalcNumbers] = useState(null)
  const [calcTouched, setCalcTouched] = useState(false)

  // Arriving from a deal card: open the calculator on that deal. A deal the
  // visitor picked on purpose counts as a scenario they ran.
  useEffect(() => {
    if (!dealParam) return
    setCalcSlug(dealParam)
    if (runnable.some((l) => l.slug === dealParam)) setCalcTouched(true)
  }, [dealParam, runnable])

  // The calculator mounts only once the deals have loaded, so the scroll waits
  // for it; scrollToElement keeps correcting while images above it settle.
  useEffect(() => {
    if (hash !== '#calculator' || !calcReady) return
    // The section's inner grid, not the section: Lenis adds the section's
    // scroll-margin on top of the offset, which scrollToElement then reads as
    // off target. The grid has none, and lands the heading under the navbar.
    return scrollToElement(document.getElementById('calculator')?.firstElementChild, { offset: -90 })
  }, [hash, calcReady, dealParam])
  const scenario = calcTouched ? capScenarioContext(calcListing, calcNumbers) : null

  const scrollToInquire = (event) => {
    event.preventDefault()
    const target = document.getElementById('inquire')
    if (!target) return
    if (lenis.current) lenis.current.scrollTo(target, { offset: -90 })
    else target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const extraFields = useMemo(
    () => [
      { name: 'investorType', label: 'Investor type', type: 'select', options: INVESTOR_TYPE_OPTIONS },
      { name: 'investmentRange', label: 'Intended investment range', type: 'text', placeholder: 'e.g. $100,000 – $250,000' },
      { name: 'accreditationStatus', label: 'Accreditation status', type: 'select', options: ACCREDITATION_OPTIONS },
      { name: 'timeline', label: 'Timeline', type: 'text', placeholder: 'e.g. Ready now / Next 6 months' },
    ],
    []
  )

  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      gsap.from('[data-hero-copy] > *', { y: 28, opacity: 0, duration: 0.8, ease: 'brand', stagger: 0.1 })
      gsap.from('[data-hero-visual]', {
        scale: 1.1,
        opacity: 0,
        duration: 1.2,
        ease: 'brand',
        // A `.from()` leaves its inline transform behind for good, and a layer
        // that still carries one stays composited — which is what antialiases
        // its clipped bottom edge into a hairline over the section below.
        clearProps: 'transform,opacity',
      })
      gsap.utils.toArray('[data-reveal]').forEach((el) => {
        gsap.fromTo(
          el,
          { y: 32, opacity: 0 },
          { y: 0, opacity: 1, duration: 0.7, ease: 'brand', scrollTrigger: { trigger: el, start: 'top 84%' } }
        )
      })
    },
    { scope }
  )

  return (
    <div ref={scope} className="overflow-x-hidden bg-base text-content">
      <section className="relative overflow-hidden bg-void px-gutter text-white md:min-h-[36rem]">
        {page.heroImage && (
          <div data-hero-visual className="bleed-fill">
            <img src={sized(page.heroImage, 'full')} alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-[linear-gradient(100deg,#0c151b_0%,rgba(12,21,27,.88)_32%,rgba(12,21,27,.35)_68%,rgba(12,21,27,.2)_100%)]" />
            <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(12,21,27,.6)_0%,transparent_55%)]" />
          </div>
        )}
        <div className="relative mx-auto flex min-h-[19rem] w-full max-w-[1360px] flex-col justify-end pb-6 pt-24 md:min-h-[36rem] md:pb-20 md:pt-40">
          <div data-hero-copy className="max-w-[42rem]">
            <p className="font-body text-[12px] font-bold uppercase tracking-[0.22em] text-accent-soft">{page.heroEyebrow}</p>
            <h1 className="mt-2.5 md:mt-5 max-w-[16ch] text-balance font-display font-bold uppercase leading-[0.98] tracking-[-0.04em] [font-size:clamp(2.1rem,5.5vw,4.6rem)]">
              {page.heading}
            </h1>
            <p className="mt-3 max-w-[56ch] font-body max-md:text-[15px] max-md:leading-[1.55] md:mt-6 text-[16px] leading-[1.75] text-white/70">{page.paragraph}</p>
          </div>
        </div>
      </section>

      {/* The deals come first: they are what most visitors open this page for. */}
      <section data-band="light" data-reveal className="px-gutter py-section md:py-28">
        <div className="mx-auto max-w-[1360px]">
          <p className="font-body text-xs font-bold uppercase tracking-[0.14em] text-content/60">Structured for CAP / NNN investment</p>
          <CapListingGrid
            items={loaded ? capListings : []}
            limit={6}
            phoneLimit={3}
            phoneMore={capListings.length <= 6}
            className="mt-4 md:mt-6"
            emptyState={!loaded ? <DataPending of="properties" className="mt-6 min-h-[28rem]" /> : (
              <div className="mt-6 rounded-panel border border-dashed border-content/20 px-5 py-8 text-center sm:px-8 sm:py-10">
                <p className="font-display text-lg font-bold text-content">CAP / NNN listings are still being structured</p>
                <p className="mx-auto mt-2 max-w-md font-body text-[14px] leading-relaxed text-content/60">
                  Stabilized properties will be shown here once they're set up for CAP / NNN investment.
                </p>
              </div>
            )}
          />
          {capListings.length > 6 && (
            <Link
              to="/cap-properties"
              className="mt-3 inline-flex min-h-11 items-center gap-2.5 max-md:w-full max-md:justify-center md:mt-10 md:min-h-12 rounded-full border border-[var(--color-line)] px-7 font-body text-[14px] font-semibold uppercase tracking-[0.1em] text-content/75 transition-colors duration-300 hover:border-ember/60 hover:text-ember focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent"
            >
              See all {capListings.length} listings →
            </Link>
          )}
        </div>
      </section>

      {/* The two tracks sit side by side from `lg` so they read as a choice
          between alternatives rather than as two chapters, and stack below it.
          Each keeps its own `id` — `#property-cap` is what the properties
          page's "Show more" links to, and what the enquiry form's track
          selector writes. */}
      <section data-band="light" className="bg-surface-alt px-gutter py-section md:py-28">
        <div className="mx-auto max-w-[1360px]">
          <div className="grid gap-6 md:gap-16 lg:grid-cols-2 lg:gap-0">
            {[
              { track: TRACKS[0], description: page.planningPhase?.description, rows: planningRows },
              { track: TRACKS[1], description: page.propertyCap?.description, rows: capRows },
            ].map(({ track: t, description, rows }, index) => (
              <article
                key={t.id}
                id={t.id}
                data-reveal
                className={`flex scroll-mt-24 flex-col ${index === 0 ? 'lg:pr-12 xl:pr-16' : 'border-t border-line pt-6 md:pt-16 lg:border-l lg:border-t-0 lg:pl-12 lg:pt-0 xl:pl-16'}`}
              >
                <span aria-hidden className={`block h-1 w-14 rounded-full ${TONE[t.tone].bar}`} />
                <p className={`mt-3 font-body text-xs md:mt-6 font-bold uppercase tracking-[0.14em] ${TONE[t.tone].text}`}>{t.label}</p>
                <h2 className="mt-1.5 max-w-[24ch] text-balance font-display md:mt-3 text-[1.6rem] md:text-[clamp(1.9rem,3.5vw,3rem)] font-bold leading-[1.05] tracking-[-0.035em]">
                  {t.name}
                </h2>
                {description && (
                  <ReadMore lines={4} className="mt-2.5 max-w-[62ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-5 md:leading-[1.75]">
                    <p>{description}</p>
                  </ReadMore>
                )}
                <div className="mt-4 md:mt-10">
                  <TrackFacts rows={rows} />
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* After the deals rather than before them: a visitor arrives here having
          seen the prices and cap rates, and the next question is what one of
          them would cost to carry. `#calculator` is linkable. */}
      {calcListing && (
        <CapCalculator
          id="calculator"
          className="border-t border-line"
          listing={calcListing}
          section={capSection}
          heading="Run the numbers on a CAP deal"
          intro="Choose a deal, a rate and a loan term. Every figure uses that deal’s price and rent, and the same formulas as our loan price sheet."
          picker={
            <DealPicker
              listings={runnable}
              value={calcListing.slug}
              onChange={(slug) => {
                setCalcSlug(slug)
                setCalcTouched(true)
              }}
            />
          }
          cta={{ label: 'Ask about this deal', href: '#inquire', onClick: scrollToInquire }}
          onNumbers={setCalcNumbers}
          onUserChange={() => setCalcTouched(true)}
        />
      )}

      <Testimonials sectionKey="invest_testimonials" id="invest-testimonials" />

      <section id="inquire" data-band="light" data-reveal className="px-gutter py-section md:py-28">
        <div className="mx-auto max-w-[1360px]">
          <div className="mb-3 rounded-panel border border-line bg-surface-alt p-4 md:mb-8 md:p-9">
            <p className="font-body text-[11px] font-bold uppercase tracking-[0.15em] text-content/60">Which track interests you?</p>
            <div role="group" aria-label="Track" className="mt-3 flex flex-wrap gap-2 md:mt-5 md:gap-3">
              <button
                type="button"
                onClick={() => setTrack('')}
                aria-pressed={track === ''}
                className={`min-h-11 rounded-full border px-4 text-center font-body text-[13px] font-bold transition-colors md:h-12 md:px-5 ${track === '' ? 'border-accent bg-accent/10 text-accent' : 'border-content/15 text-content/60 hover:border-content/35'}`}
              >
                Both / not sure yet
              </button>
              {TRACKS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTrack(t.id)}
                  aria-pressed={track === t.id}
                  className={`min-h-11 rounded-full border px-4 text-center font-body text-[13px] font-bold transition-colors md:h-12 md:px-5 ${
                    track === t.id ? TONE[t.tone].selected : 'border-content/15 text-content/60 hover:border-content/35'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
            {/* Said out loud, with a way out: the form is about to send
                something the visitor did not type into it. */}
            {scenario && (
              <p className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1 border-t border-line pt-5 font-body text-[13px] text-content/65">
                <span>
                  Sent with your inquiry:{' '}
                  <span className="font-semibold text-content">
                    {scenario.calculatorDeal} · {scenario.calculatorPrice} · {scenario.calculatorTerms}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setCalcTouched(false)}
                  className="min-h-11 font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:min-h-0"
                >
                  Don&apos;t include
                </button>
              </p>
            )}
          </div>
          <QuoteForm
            source="invest"
            eyebrow="Investor inquiry"
            heading="Request investor information"
            description="Tell us a bit about what you're looking for, and our investor relations team will follow up."
            context={{ track: TRACKS.find((t) => t.id === track)?.name || 'Both / not sure yet', ...scenario }}
            extraFields={extraFields}
            messageLabel="Anything else we should know?"
            messagePlaceholder="Questions, background, or specific properties you're interested in"
          />
        </div>
      </section>
    </div>
  )
}
