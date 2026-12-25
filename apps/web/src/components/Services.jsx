import { useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { dealCards } from '../lib/reveal'
import { useSection } from '../context/ContentContext'
import { sized } from '../lib/images'
import { serviceImage } from '../lib/expertise'
import watermark from '../assets/watermark-p.svg'
import SectionIntro from './SectionIntro'

gsap.registerPlugin(ScrollTrigger)

/**
 * The four ways to work with Prime beyond buying or leasing a unit.
 *
 * Photographs rather than the icon tiles this section used to carry. Four
 * line-art glyphs in four rounded squares is the shape every services section
 * on the internet already has, and it says nothing — an icon of a chair is not
 * evidence of an interiors practice. A photograph of the work is.
 *
 * The label sits under its image rather than on it. On it, the type has to
 * survive whatever the photograph is doing behind it and picks up a scrim to
 * do so; under it, the picture stays a picture.
 */
export default function Services() {
  const { eyebrow, heading, paragraph, items } = useSection('services_home')
  const navigate = useNavigate()
  const scope = useRef(null)

  // The same card entrance the units and properties teasers above use, on the
  // same curve and the same stagger. Matching them is the point: three card
  // grids on one page that each arrive differently read as three components
  // that happen to sit together rather than as one page.
  useGSAP(
    () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      const deal = dealCards(scope.current?.querySelectorAll('[data-service-card]'))
      return () => deal?.kill()
    },
    // Keyed to the card count for the reason Properties spells out: the items
    // arrive from the CMS after mount, so a tween built on the first pass is
    // built over nothing and never runs again.
    { scope, dependencies: [items?.length ?? 0], revertOnUpdate: true }
  )

  if (!items?.length) return null

  const go = (to) => (e) => {
    if (!to || /^https?:/.test(to)) return
    e.preventDefault()
    navigate(to)
  }

  return (
    <section
      data-section-reveal="off"
      id="services"
      data-band="light"
      ref={scope}
      className="bg-base px-gutter py-section text-content md:py-section-lg"
    >
      <div className="mx-auto max-w-[1560px]">
        <SectionIntro
          eyebrow={eyebrow}
          heading={heading}
          paragraph={paragraph}
          align="center"
          className="mx-auto"
        />

        {/* The grid counts its own columns. It was `grid-cols-2 md:grid-cols-4`
            inside the old stepped gutter, and the two steps landed on the same
            pixel: at 767px a card was 349px wide, at 768px it was 124px — the
            viewport grew by one pixel and every card lost 64% of its width,
            with the title already pinned to its clamp floor so the whole loss
            fell on the photograph. It did not recover 349px until 1668px.

            `auto-fit` takes a column only when one fits and collapses the empty
            tracks, so with four items it never exceeds four columns and never
            drops a card below 11rem — roughly where these photographs stop
            carrying anything. It also removes the need for a single-column
            base: under ~11rem it stacks on its own, which is what the narrowest
            phones wanted anyway. */}
        {/* Two by two on a phone, stated outright: 390px less the gutters is a
            few pixels short of two 11rem tracks, so `auto-fit` stacked all four
            photographs one under the other. */}
        <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-4 md:mt-16 md:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] md:gap-6">
          {items.map((item) => {
            // A card with nowhere to go is still worth showing — the four
            // together are the message. It just must not be a link, or the
            // keyboard collects four tab stops that do nothing.
            const Tag = item.href ? 'a' : 'div'
            // The same photograph the Expertise page gives this service. The
            // CMS rows carry an empty `image`, so this band drew its watermark
            // placeholder for all four while the pictures sat unused in
            // `public/images/expertise` — resolved through the shared map, the
            // two pages now agree, and a CMS upload still overrides both.
            const image = serviceImage(item)
            return (
              <li key={item.title} data-service-card>
                <Tag
                  {...(item.href ? { href: item.href, onClick: go(item.href) } : {})}
                  className="group block outline-none"
                >
                  <div className="relative overflow-hidden rounded-panel bg-surface-alt">
                    {image ? (
                      <img
                        src={sized(image, 'card')}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        data-unveil
                        className="aspect-4/3 w-full object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.06]"
                      />
                    ) : (
                      // Branded rather than blank, for a service with no
                      // photograph — a fifth capability added through the CMS
                      // before its picture is uploaded. An empty grey rectangle
                      // reads as a broken image; the mark reads as a picture
                      // that is coming. No stand-in photography is invented
                      // here — a stock building presented as Prime's work is a
                      // fabricated claim, however temporary.
                      <div
                        aria-hidden
                        className="flex aspect-4/3 w-full items-center justify-center bg-[radial-gradient(120%_120%_at_50%_0%,var(--color-prime-soft),transparent)]"
                      >
                        <img src={watermark} alt="" className="w-1/4 opacity-25" />
                      </div>
                    )}
                    {item.href && (
                      <span className="pointer-events-none absolute inset-0 rounded-panel ring-0 ring-accent transition-[box-shadow] duration-300 group-focus-visible:ring-2" />
                    )}
                  </div>

                  <p
                    className="mt-2 font-display text-[1rem] font-medium leading-tight tracking-[-0.01em] text-content/65 transition-colors duration-300 group-hover:text-content md:mt-4 md:[font-size:clamp(1.05rem,1.6vw,1.5rem)]"
                  >
                    {item.title}
                  </p>
                </Tag>
              </li>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
