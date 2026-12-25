import { Link } from 'react-router-dom'
import { motion, useReducedMotion } from 'motion/react'
import ArrowRight from './ArrowRight'
import { UnitGallery } from './UnitDetailCard'
import { coverImage } from '../lib/covers'
import { sized, srcSetFor } from '../lib/images'
import { rise, stagger } from '../lib/motion'
import { unitNoun } from '../lib/unitPage'
import { unitLabelParts } from '../lib/units'
import { unitStatusMeta } from '../lib/unitStatus'

// The property hero's title scale, stepped down as a combined suite's label
// grows: "Units 101 + 102 + 103 + 106" at the size of "Unit 700" is four lines.
const titleSize = (label) => {
  // A run of units ("707 to 714") is one part as long as a pair.
  const count = Math.max(unitLabelParts(label).length, unitNoun(label) === 'Units' ? 2 : 1)
  if (count <= 1) return 'text-[2.25rem] md:[font-size:clamp(2.75rem,11vw,6.5rem)]'
  if (count === 2) return 'text-[2rem] md:[font-size:clamp(2.35rem,8vw,4.75rem)]'
  return 'text-[1.75rem] md:[font-size:clamp(2rem,6vw,3.5rem)]'
}

/**
 * The unit page's opening screen: the property hero's frame — full-bleed
 * photograph, breadcrumb, title low on the left, figures on glass to the right
 * — with the unit's own photographs framed over it.
 *
 * The photograph behind is the property's, not the unit's. Unit photographs
 * are mostly portrait phone shots of one doorway; stretched across a desktop
 * they keep a strip of blank wall. So the place is the backdrop and the unit
 * is the picture, and each is shown as what it is. With no photographs of the
 * unit yet, the hero says so rather than letting the plaza pass for it.
 */
export default function UnitHero({ property, building, unit, title, images, figures, crumbs, summary, children }) {
  const reduced = useReducedMotion()
  const meta = unitStatusMeta(unit.status)
  const parts = unitLabelParts(unit.label)
  const backdrop = coverImage(property, images.length ? 'detailHero' : 'unitFallback')

  return (
    <section className="relative overflow-hidden bg-void text-white">
      {backdrop && (
        <div className="bleed-fill overflow-hidden">
          <img
            src={sized(backdrop, 'full')}
            srcSet={srcSetFor(backdrop, 'full')}
            sizes="100vw"
            alt=""
            fetchPriority="high"
            className="size-full object-cover"
          />
          {/* The property hero's three scrims: one for the copy on the left,
              one for the foot, one for the breadcrumb and navbar. */}
          <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(12,21,27,0.95)_0%,rgba(12,21,27,0.8)_45%,rgba(12,21,27,0.5)_100%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(12,21,27,0.86)_0%,transparent_50%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(12,21,27,0.74)_0%,transparent_40%)]" />
        </div>
      )}

      <div className="relative mx-auto flex max-w-[1560px] flex-col px-gutter pb-6 pt-20 md:pb-10 md:pt-36 lg:min-h-[100svh]">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-x-2.5 font-body text-[12px] font-bold uppercase tracking-[0.16em] text-white/70">
            {crumbs.map(([label, href]) => (
              <li key={href} className="flex items-center gap-2.5">
                <Link
                  to={href}
                  className="inline-flex min-h-11 items-center transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
                >
                  {label}
                </Link>
                <span aria-hidden className="text-white/40">›</span>
              </li>
            ))}
            <li aria-current="page" className="text-white">{title}</li>
          </ol>
        </nav>

        <motion.div
          variants={stagger}
          initial={reduced ? false : 'hidden'}
          animate="show"
          className="mt-3 grid grid-cols-1 items-end gap-5 md:mt-8 md:gap-10 lg:mt-auto lg:grid-cols-[minmax(0,1fr)_minmax(24rem,32rem)] lg:gap-16 lg:pt-10"
        >
          <div className="min-w-0">
            <motion.p variants={rise} className="font-body text-[11px] font-bold uppercase tracking-[0.14em] text-white/70 sm:text-[12px] sm:tracking-[0.2em]">
              {[building.building, property.address].filter(Boolean).join(' · ')}
            </motion.p>
            <motion.div variants={rise} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 md:mt-5 md:gap-x-6 md:gap-y-4">
              {/* The status chip sits beside the heading, not in it, so the H1
                  reads "Unit 101" rather than "Unit 101Leased". */}
              <h1 className={`min-w-0 font-display font-bold leading-[0.95] tracking-[-0.05em] ${titleSize(unit.label)}`}>
                {unitNoun(unit.label)}{' '}
                {parts.map((part, i) => (
                  <span key={`${part}-${i}`} className="whitespace-nowrap">
                    {part}
                    {i < parts.length - 1 && <span className="px-[0.12em] text-white/40">+</span>}
                    <wbr />
                  </span>
                ))}
              </h1>
              <span className={`rounded-full px-3 py-1 font-body text-[12px] font-bold md:px-4 md:py-2 md:text-[13px] ${meta.chip}`}>{meta.label}</span>
            </motion.div>

            <motion.p variants={rise} className="mt-3 max-w-[40rem] whitespace-pre-line text-pretty font-body text-[15px] leading-[1.55] md:mt-7 md:leading-[1.75] text-white/80 md:text-[18px]">
              {summary}
            </motion.p>

            <motion.div variants={rise} className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 md:mt-9 md:gap-y-4">
              {children}
            </motion.div>
          </div>

          <motion.div variants={rise} className="min-w-0">
            {images.length > 0 ? (
              <UnitGallery images={images} label={unit.label} frameClassName="aspect-[3/2] w-full" />
            ) : (
              backdrop && (
                <p className="font-body text-[13px] leading-relaxed text-white/75">
                  Photographs of this unit are on the way. Pictured: {property.name}.
                </p>
              )
            )}
            {figures.length > 0 && (
              // The hero panel of the property page, wrapping rather than fixed
              // at three across: two to four figures, some as long as a price
              // per square foot.
              <dl className="mt-3 flex flex-wrap gap-px md:mt-4 overflow-hidden rounded-2xl border border-white/25 bg-white/20 shadow-[0_24px_80px_-38px_rgba(0,0,0,0.9)] backdrop-blur-[3px]">
                {figures.map(([term, value]) => (
                  <div
                    key={term}
                    className="min-w-0 flex-1 basis-[8rem] bg-charcoal/40 px-3.5 py-2 md:basis-[9.5rem] [text-shadow:0_1px_3px_rgba(12,21,27,0.95)] md:px-5 md:py-4"
                  >
                    <dt className="font-body text-[10px] font-bold uppercase tracking-[0.18em] text-white/75">{term}</dt>
                    <dd className="mt-0.5 break-words font-display text-[16px] md:mt-1.5 font-bold tabular-nums tracking-[-0.02em] text-white md:text-xl">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </motion.div>
        </motion.div>
      </div>
    </section>
  )
}

/** The hero's one filled action, drawn like the property hero's Enquire. */
export function HeroAction({ href, onClick, children }) {
  return (
    <a
      href={href}
      onClick={onClick}
      className="primary-button-flood group inline-flex h-12 items-center gap-4 rounded-full bg-accent py-1 pl-6 pr-1 md:h-14 md:gap-5 md:py-1.5 md:pl-7 md:pr-1.5 font-body text-[14px] font-bold uppercase tracking-[0.05em] text-white transition duration-300 hover:bg-prime-deep active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white dark:text-void"
    >
      {children}
      <span className="grid size-10 place-items-center rounded-full bg-white text-charcoal md:size-11">
        <ArrowRight className="size-4 -rotate-45 transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
      </span>
    </a>
  )
}
