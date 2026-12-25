import { useMemo, useRef, useState } from 'react'
import { motion } from 'motion/react'
import LotsSiteModel from './LotsSiteModel'
import Prose from './Prose'
import ReadMore from './ReadMore'
import { usePhoneLimit } from '../hooks/usePhoneLimit'
import { sized } from '../lib/images'
import { cardRise, cardStagger, inViewOnce } from '../lib/motion'
import { scrollToElement } from '../lib/scrollToElement'
import { unitStatusMeta } from '../lib/unitStatus'

// Land sold by the lot (Rio Ranch), from `detail.lots`:
//
//   { heading, intro, note, sitePlan: { src, alt }, rows: [{ lot, acres, landSf,
//     pricePerSf?, price?, status }] }
//
// One record per lot, as numbers, so availability and price change in one
// place and the page does the formatting. Price fields are optional: the
// content script leaves them off while prices are unapproved (SHOW_LOT_PRICES),
// and a field no lot carries is not shown at all, rather than as a column of
// dashes. `status` reuses the unit statuses; a lot with none reads as available.
//
// Lots still for sale get a card each. The rest are one row of letters under
// them: a visitor wants to know they are gone, not to read their sizes.

const acres = (n) => (Number.isFinite(n) ? n.toFixed(2) : '')
const sf = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US') : '')
const usd = (n) => (Number.isFinite(n) ? `$${n.toLocaleString('en-US')}` : '')

const FIELDS = [
  ['acres', 'Acres', acres],
  ['landSf', 'Land area (SF)', sf],
  ['pricePerSf', 'Price per SF', usd],
  ['price', 'Price', usd],
]

const isOpen = (row) => (row.status || 'available') === 'available'

export default function PropertyLots({ property, lots, siteModel }) {
  const rows = useMemo(() => (lots?.rows ?? []).filter((row) => row?.lot), [lots])
  const [selected, setSelected] = useState(null)
  const planRef = useRef(null)
  const list = usePhoneLimit(rows.filter(isOpen).length, 6, 'lots')
  const gone = usePhoneLimit(rows.length - rows.filter(isOpen).length, 10)
  if (!rows.length) return null
  const available = rows.filter(isOpen)
  const taken = rows.filter((row) => !isOpen(row))
  const has3D = Boolean(siteModel?.url)
  // From the list the plan may be a screen away, so the choice brings it back.
  const show = (lot) => {
    setSelected(lot)
    if (planRef.current) scrollToElement(planRef.current)
  }
  const fields = FIELDS.filter(([key]) => rows.some((row) => Number.isFinite(row[key])))

  return (
    <div>
      {lots.heading && (
        <h2 className="max-w-[24ch] text-balance font-display font-bold leading-[1.08] tracking-[-0.02em] text-content text-[1.6rem] md:[font-size:clamp(1.9rem,3.4vw,3rem)]">
          {lots.heading}
        </h2>
      )}
      {lots.intro && (
        <ReadMore lines={3} className="mt-3 max-w-[68ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-6 md:leading-[1.7]">
          <Prose text={lots.intro} />
        </ReadMore>
      )}

      {/* The 3D site plan stands in for the flat one when there is a model. */}
      {has3D ? (
        <div ref={planRef} className="scroll-mt-36">
          <LotsSiteModel
            property={property}
            siteModel={siteModel}
            rows={rows}
            fields={fields}
            selected={selected}
            onSelect={setSelected}
          />
        </div>
      ) : lots.sitePlan?.src && (
        <figure className="mt-5 md:mt-10 overflow-hidden rounded-2xl border border-line bg-surface">
          <img
            src={sized(lots.sitePlan.src, 'full')}
            alt={lots.sitePlan.alt || ''}
            loading="lazy"
            decoding="async"
            className="h-auto w-full object-contain"
          />
        </figure>
      )}

      <motion.ul
        variants={cardStagger}
        initial="hidden"
        whileInView="show"
        viewport={inViewOnce}
        className="mt-4 grid grid-cols-1 gap-2 md:mt-10 md:gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      >
        {available.map((row, i) => {
          const status = unitStatusMeta(row.status)
          return (
            <motion.li
              key={row.lot}
              variants={cardRise}
              // On a phone a lot is one short row — letter and status, then
              // its figures — instead of a card a fifth of the screen tall.
              className={`relative min-w-0 rounded-2xl border bg-surface px-4 py-2.5 shadow-[0_18px_45px_-38px_rgba(20,28,33,.45)] transition-colors duration-200 md:px-6 md:py-5 ${list.item(i)} ${
                selected === row.lot ? 'border-accent' : 'border-line'
              } ${has3D ? 'hover:border-accent/60' : ''}`}
            >
              <div className="flex items-center justify-between gap-4">
                <p className="font-display text-[1.15rem] font-bold leading-none tracking-[-0.02em] text-content md:text-[1.5rem]">
                  {has3D ? (
                    <button
                      type="button"
                      aria-pressed={selected === row.lot}
                      onClick={() => show(row.lot)}
                      // The whole card is the target; the letter is its name.
                      className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-offset-2 focus-visible:after:outline-accent"
                    >
                      <span className="sr-only">Show on the plan: lot </span>
                      {row.lot}
                    </button>
                  ) : (
                    <>
                      <span className="sr-only">Lot </span>
                      {row.lot}
                    </>
                  )}
                </p>
                <span
                  className={`rounded-full px-3 py-1 font-body text-[11px] font-bold uppercase tracking-[0.12em] ${status.pill}`}
                >
                  {status.label}
                </span>
              </div>
              <dl className="mt-1.5 grid grid-cols-2 gap-x-4 gap-y-1 md:mt-5 md:gap-y-3 md:border-t md:border-line md:pt-4">
                {fields.map(([key, label, format]) => (
                  <div key={key} className="flex min-w-0 flex-row-reverse items-baseline justify-end gap-1.5 md:block">
                    <dt className="font-body text-[12px] text-content/60 md:text-[11px] md:font-bold md:uppercase md:tracking-[0.14em]">{label}</dt>
                    <dd className="font-body text-[15px] md:mt-1 md:text-[16px] font-medium tabular-nums text-content">
                      {format(row[key]) || '—'}
                    </dd>
                  </div>
                ))}
              </dl>
            </motion.li>
          )
        })}
      </motion.ul>
      {list.button}

      {taken.length > 0 && (
        <div className="mt-5 md:mt-8">
          <h3 className="font-body text-[13px] font-bold uppercase tracking-[0.14em] text-content/70">No longer available</h3>
          <ul className="mt-2 flex flex-wrap gap-2 md:mt-4">
            {taken.map((row, i) => {
              const status = unitStatusMeta(row.status)
              return (
                <li
                  key={row.lot}
                  className={`inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 font-body text-[14px] font-medium text-content/80 md:py-1.5 ${gone.item(i)}`}
                >
                  <span aria-hidden className={`size-2 rounded-full ${status.swatch}`} />
                  {row.lot}
                  <span className="sr-only">, {status.label}</span>
                </li>
              )
            })}
          </ul>
          {gone.button}
        </div>
      )}

      {lots.note && (
        <div className="mt-4 max-w-[68ch] md:mt-6 font-body text-[14px] leading-[1.7] text-content/60">
          <Prose text={lots.note} />
        </div>
      )}
    </div>
  )
}
