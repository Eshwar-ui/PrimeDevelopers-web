import { useRef } from 'react'
import { Quotes, Star } from '@phosphor-icons/react'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { dealCards } from '../lib/reveal'
import { parallax } from '../lib/parallax'
import { useSection } from '../context/ContentContext'
import { sized } from '../lib/images'
import watermark from '../assets/watermark-p.svg'

gsap.registerPlugin(ScrollTrigger)

function Stars({ count = 5 }) {
  const filled = Math.max(0, Math.min(5, Math.round(count)))

  return (
    <div className="flex items-center gap-1" role="img" aria-label={`${filled} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => (
        <Star
          key={index}
          aria-hidden
          weight={index < filled ? 'fill' : 'regular'}
          className={index < filled ? 'size-4 text-[#ffb000]' : 'size-4 text-bone/20'}
        />
      ))}
    </div>
  )
}

function Avatar({ src, name }) {
  if (src) {
    return (
      <img
        src={sized(src, 'logo')}
        alt=""
        loading="lazy"
        decoding="async"
        className="size-12 shrink-0 rounded-full object-cover"
      />
    )
  }

  const initials = (name ?? '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()

  return (
    <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-accent/15 font-body text-sm font-bold text-accent-soft">
      {initials}
    </span>
  )
}

function ParallaxWatermark({ index }) {
  const frameRef = useRef(null)
  const markRef = useRef(null)
  const distance = 34 + (index % 3) * 8
  const rotate = -13 + (index % 3) * 2

  // Moved onto ScrollTrigger with the chapters. This watermark and the section
  // it sits in used to drift on two different clocks — Motion's rAF here, the
  // GSAP ticker there — so the mark and its own card disagreed by a frame about
  // where the page was, which is visible precisely because they overlap.
  useGSAP(
    () => {
      const layer = parallax(markRef.current, { depth: distance })
      return () => layer?.kill()
    },
    { scope: frameRef, dependencies: [distance] }
  )

  return (
    <span ref={frameRef} aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {/* The rotation is static and stays in CSS, so the scrub owns `y` alone
          and never has to rebuild a transform it does not control. */}
      <img
        ref={markRef}
        src={watermark}
        alt=""
        style={{ rotate: `${rotate}deg` }}
        className="absolute -bottom-24 -right-10 w-60 max-w-none opacity-[0.14]"
      />
    </span>
  )
}

export default function Testimonials({ sectionKey = 'testimonials', id = 'testimonials' }) {
  const { eyebrow, heading, paragraph, items: ownItems } = useSection(sectionKey)
  const homeItems = useSection('testimonials').items

  // A page with no quotes of its own borrows the home set rather than
  // dropping the section, keeping its own eyebrow and heading. Adding real
  // ones under Content → <page> testimonials replaces the borrowed set.
  const items = ownItems?.length ? ownItems : homeItems
  const scope = useRef(null)

  // The card entrance, on the grid sections' numbers. The rail is wider than
  // the viewport, so the cards past the right edge spend their stagger
  // off-screen and are already resting by the time anyone scrolls to them —
  // the sequence is only ever read on the two or three cards actually in
  // frame, which is the same thing the grids above show.
  //
  // This runs on every page that mounts the section, not just the homepage.
  // That is intended: the entrance belongs to the component, and a quote rail
  // that animates on one route and not another is the inconsistency, not the
  // fix for one.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const deal = dealCards(scope.current?.querySelectorAll('[data-quote-card]'))
      return () => deal?.kill()
    },
    // CMS-fed, so the tween is rebuilt once the quotes land rather than being
    // built over an empty rail on the first pass.
    { scope, dependencies: [items?.length ?? 0], revertOnUpdate: true }
  )

  if (!items?.length) return null

  return (
    <section
      data-section-reveal="off" ref={scope} id={id} className="bg-base px-gutter py-section text-content md:py-section-lg">
      <div className="mx-auto max-w-[1560px]">
        <header className="mx-auto flex max-w-[1040px] flex-col items-center text-center">
          {eyebrow && (
            <p className="flex items-center gap-3 font-body text-xs font-medium uppercase tracking-[0.04em] text-[#00a9ee]">
              <span aria-hidden className="h-px w-16 bg-[#00a9ee]/55" />
              {eyebrow}
              <span aria-hidden className="h-px w-16 bg-[#00a9ee]/55" />
            </p>
          )}

          {heading && (
            /* No `md:whitespace-nowrap`. It forbade wrapping from 768px up,
               which was precisely where the measure was narrowest under the
               old stepped gutter, and the clamp sits on its 32px floor
               everywhere below 1016px so the type could not shrink to help
               either. The shipped heading measured within a few percent of the
               column — fits or overflows depending on the face — and it is CMS
               copy, so one longer word would have pushed it into the page
               gutters permanently with no wrap to catch it. `text-balance`
               gives the even two-line break the no-wrap was reaching for,
               without betting the layout on the length of a string an editor
               controls. */
            <h2 className="mt-2.5 text-balance font-display text-[1.6rem] font-bold md:mt-5 md:text-[clamp(2rem,3.15vw,3rem)] leading-[1.08] tracking-[-0.025em] text-content">
              {heading}
            </h2>
          )}

          {paragraph && (
            <p className="mt-2.5 max-w-[56ch] font-body text-[14px] md:mt-5 leading-[1.55] text-content/60">
              {paragraph}
            </p>
          )}
        </header>

        <ul
          aria-label="Client testimonials"
          tabIndex={0}
          className="mt-5 flex snap-x snap-proximity gap-3 overflow-x-auto overscroll-x-contain pb-1 md:mt-14 md:gap-6 md:pb-5 scroll-smooth outline-none [scrollbar-color:color-mix(in_srgb,var(--color-content)_22%,transparent)_transparent] [scrollbar-width:thin] focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-base md:mt-16 xl:gap-7"
        >
          {items.map((testimonial, index) => (
            <li
              key={testimonial.name}
              data-quote-card
              className="w-[88%] shrink-0 snap-start sm:w-[70%] md:w-[calc((100%-1.5rem)/2)] xl:w-[calc((100%-3.5rem)/3)]"
            >
              <figure className="group relative flex h-full flex-col overflow-hidden rounded-[20px] bg-[#141e22] px-5 py-5 md:min-h-[390px] md:px-8 md:py-9 shadow-[0_14px_40px_-28px_rgba(0,0,0,0.8)] transition-[transform,translate,scale,rotate,box-shadow] duration-500 ease-brand hover:-translate-y-1 hover:shadow-[0_24px_54px_-28px_rgba(0,0,0,0.95)] motion-reduce:transform-none md:px-9 md:py-10">
                <ParallaxWatermark index={index} />

                <Quotes aria-hidden className="relative size-6 text-[#006a9d] md:size-8" />

                <blockquote className="relative mt-3 flex-1 font-body text-[15px] leading-[1.55] text-white/92 md:mt-7 md:text-[16px] md:leading-[1.78]">
                  &ldquo;{testimonial.quote}&rdquo;
                </blockquote>

                <div className="relative mt-3 md:mt-5">
                  <Stars count={testimonial.rating ?? 5} />
                </div>

                <figcaption className="relative mt-3 flex md:mt-6 items-center gap-3.5">
                  <Avatar src={testimonial.avatar} name={testimonial.name} />
                  <div className="min-w-0">
                    <p className="truncate font-display text-[16px] font-semibold leading-tight text-white">
                      {testimonial.name}
                    </p>
                    {/* The role wraps to a second line rather than truncating.
                        It reads "Managing Partner · Balcones Capital" — title
                        then company — so one clipped line loses exactly the
                        half that identifies who is speaking, and on a 360px
                        card it was clipping every one of them. The card's
                        `min-h` already leaves room for the extra line. */}
                    {testimonial.role && (
                      <p className="mt-1 line-clamp-2 font-body text-[12px] leading-snug text-[#6d7f9d]">
                        {testimonial.role}
                      </p>
                    )}
                  </div>
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}