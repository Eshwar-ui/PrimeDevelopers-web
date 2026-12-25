import { motion } from 'motion/react'
import { cardRise, cardStagger, inViewOnce } from '../lib/motion'
import { buildingFromResourceLabel } from '../lib/investment'
import { resourceKind } from '../lib/resourceKinds'
import { marketplaceLogo } from '../lib/marketplaceLogos'
import SectionTag from './SectionTag'

/**
 * A property's take-aways (`detail.resourceLinks`) — flyers, maps, the Crexi
 * and LoopNet listings — as a band of tiles. Shared by the property page and
 * the unit page.
 *
 * The per-building CAP rate flyers are left out: the client asked for that row
 * to go. A CAP-rate label only counts as one if its building actually exists;
 * anything unmatched stays an ordinary tile. A property whose only resources
 * were building flyers has no section left, rather than a heading over nothing.
 */
export default function ResourceSection({ property, label, heading }) {
  const buildings = property.detail?.floorPlans?.buildings ?? []
  const others = (property.detail?.resourceLinks ?? []).filter(
    (link) => link?.url && link?.label && !buildingFromResourceLabel(link.label, buildings),
  )
  if (!others.length) return null

  return (
    <section id="resources" data-band="light" className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-28 max-md:[#spaces+&]:pt-0">
      {/* Capped to the site measure like the overview and location
          bands. Uncapped, this was the one section still running to
          the window edge at 1800px while the sections either side of
          it stopped at 1560. */}
      <div className="mx-auto max-w-[1560px]">
        <SectionTag>{label}</SectionTag>
        {heading && (
          <h2 className="mt-3 max-w-[20ch] text-balance font-display font-bold leading-[1.08] tracking-[-0.02em] text-content md:mt-6 text-[1.6rem] md:[font-size:clamp(1.9rem,3.4vw,3rem)]">
            {heading}
          </h2>
        )}

        <motion.div
          variants={cardStagger}
          initial="hidden"
          whileInView="show"
          viewport={inViewOnce}
          // Two rules, and both are needed.
          //
          // The column count is the item count, capped per rung —
          // not `auto-fit`, which derives its repetition from the
          // *max* track sizing function and so stretches a ceiling
          // into more tracks than there are tiles.
          //
          // The track carries a ceiling rather than being `1fr`,
          // so a property with one link gets a tile, not a banner
          // the width of the section.
          style={{
            '--sc-sm': Math.min(others.length, 2),
            '--sc-lg': Math.min(others.length, 3),
            '--sc-xl': Math.min(others.length, 5),
          }}
          className="mt-4 grid grid-cols-2 gap-2 md:mt-10 md:gap-3 sm:grid-cols-[repeat(var(--sc-sm),minmax(0,21rem))] lg:grid-cols-[repeat(var(--sc-lg),minmax(0,21rem))] xl:grid-cols-[repeat(var(--sc-xl),minmax(0,21rem))]"
        >
          {others.map((link, i) => {
            const kind = resourceKind(link.label, link.url)
            const { Icon, action: ActionIcon } = kind
            const logo = marketplaceLogo(link.label)

            return (
              <motion.a
                key={`other-${i}`}
                variants={cardRise}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                // Hugs its content rather than `justify-between`ing
                // the chip and the label to opposite ends of a tall
                // box. Stretched apart they read as two unrelated
                // marks; the tile is now as tall as what is in it.
                className="group flex min-w-0 flex-row items-center gap-2.5 rounded-panel bg-surface p-2.5 ring-1 ring-inset ring-line sm:flex-col sm:items-stretch sm:gap-5 sm:p-5 transition-[box-shadow,translate,--tw-ring-color] duration-300 ease-brand hover:-translate-y-0.5 hover:shadow-[0_16px_34px_-26px_color-mix(in_srgb,var(--color-accent)_80%,transparent)] hover:ring-accent/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent motion-reduce:transition-none motion-reduce:hover:translate-y-0"
              >
                {link.thumbnail ? (
                  <span className="size-11 shrink-0 overflow-hidden rounded-xl">
                    <img
                      src={link.thumbnail}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="size-full object-cover"
                    />
                  </span>
                ) : logo ? (
                  // Supplied marks arrive in whatever proportion the
                  // brand draws them — the Crexi lockup is 4.7:1,
                  // the LoopNet symbol is square — so the chip is
                  // sized by its art: fixed height, auto width,
                  // capped. Forced into a square, a wordmark that
                  // wide renders about seven pixels tall.
                  //
                  // Always on the white it was drawn for, in both
                  // themes. Tinting someone else's logo to our
                  // accent is not ours to do, and neither is
                  // cropping a lockup down to its symbol.
                  //
                  // `self-center sm:self-start` because the tile
                  // turns on its side below `sm`: centred in the
                  // row, top-aligned in the column, where `stretch`
                  // would otherwise pull an auto width to the full
                  // tile. The cap tightens on a phone too — at
                  // 9.5rem the Crexi lockup took 45% of a 390px row
                  // and squeezed the label it sits beside.
                  <img
                    src={logo}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-11 w-auto max-w-[3.75rem] shrink-0 self-center rounded-xl bg-bone object-contain p-2 ring-1 ring-inset ring-line sm:max-w-[9.5rem] sm:self-start"
                  />
                ) : (
                  // `prime-soft` is the codebase's icon-tile wash
                  // and it is overridden under `.dark`, so the chip
                  // darkens with the card. A literal pale blue would
                  // read as a lit square on an unlit page.
                  <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-prime-soft text-accent">
                    <Icon aria-hidden className="size-6" />
                  </span>
                )}

                {/* The action glyph sits beside the label, never in
                    the far corner above it. At 300px wide a corner
                    glyph is most of a tile away from the only word
                    that says where it goes, which is how the first
                    pass read as an empty box with two marks
                    stranded in it.

                    Below `sm` the tile turns on its side: a phone
                    gives half a row and no height to spare, so the
                    chip and the label read across it instead of
                    stacking down it. The glyph waits for `sm`: there
                    it cost the label its last letters. */}
                <span className="flex min-w-0 flex-1 items-center justify-between gap-3 sm:items-end">
                  <span className="block min-w-0">
                    <span className="line-clamp-2 font-display text-base font-bold leading-tight sm:block sm:truncate sm:leading-normal tracking-[-0.01em] text-content transition-colors duration-300 group-hover:text-accent">
                      {link.label}
                    </span>
                    {/* What the link *is*, which the client's
                        labels do not say: "Crexi" and "Flyer" are a
                        marketplace and a PDF, and nothing on the
                        tile said so. */}
                    <span className="mt-1 block font-body text-[11px] font-bold uppercase tracking-[0.08em] text-content/70 sm:tracking-[0.16em]">
                      {kind.caption}
                    </span>
                  </span>

                  <ActionIcon
                    aria-hidden
                    weight="bold"
                    className="mb-0.5 hidden size-4 shrink-0 text-content/55 sm:block transition-[color,translate] duration-300 ease-brand group-hover:-translate-y-0.5 group-hover:text-accent motion-reduce:transition-none motion-reduce:group-hover:translate-y-0"
                  />
                </span>
              </motion.a>
            )
          })}
        </motion.div>
      </div>
    </section>
  )
}
