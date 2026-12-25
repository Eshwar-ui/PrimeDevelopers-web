import { motion } from 'motion/react'
import { rise, stagger, inViewOnce } from '../lib/motion'

// Glyphs for the highlight rows. The titles are free text an admin typed, so
// the icon is chosen by what the title says and falls back to a neutral mark.
const HIGHLIGHT_ICONS = [
  [/\b(expansive|project|size|acre|sq|square|area)\b/i, 'M3 21h18M5 21V7l7-4 7 4v14M9 21v-5h6v5'],
  [/\b(mezzanine|floor|plan|layout|level)\b/i, 'M3 3h18v18H3zM3 9h18M9 9v12'],
  [/\b(premium|feature|balcon|glass|finish)\b/i, 'M12 3l2.2 5.6L20 10l-4.4 3.4L16.8 19 12 16l-4.8 3 1.2-5.6L4 10l5.8-1.4z'],
  [/\b(traffic|location|road|access|highway|hwy)\b/i, 'M12 21s7-6.3 7-11a7 7 0 1 0-14 0c0 4.7 7 11 7 11zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'],
  [/\b(park|vehicle|car)\b/i, 'M3 13l2-6h14l2 6v6h-3v-2H6v2H3zM7 16h.01M17 16h.01'],
  [/\b(own|lease|buy|sale|invest\w*)\b/i, 'M14 7a4 4 0 1 1-3.7 5.5L3 20v-3h2v-2h2l2.3-2.3A4 4 0 0 1 14 7zM15.5 8.5h.01'],
  [/\b(demographic\w*|household\w*|population|people)\b/i, 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 11a2.5 2.5 0 1 0 0-5M17.5 20a5 5 0 0 0-2.5-4.3'],
  [/\b(zoning|zoned|zone|permit\w*)\b/i, 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'],
]
const HIGHLIGHT_FALLBACK = 'M12 4l8 8-8 8-8-8 8-8Z'

const TILE_TONES = [
  'bg-content/6 text-content/70',
  'bg-[color-mix(in_srgb,var(--color-status-available)_14%,transparent)] text-[var(--color-status-available)]',
  'bg-prime-soft text-accent',
  'bg-[color-mix(in_srgb,var(--color-ember)_16%,transparent)] text-ember',
]

function HighlightIcon({ title }) {
  const match = HIGHLIGHT_ICONS.find(([test]) => test.test(title ?? ''))
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
    >
      <path d={match ? match[1] : HIGHLIGHT_FALLBACK} />
    </svg>
  )
}

/** A property's highlights (`detail.highlights.cards`) as one ruled panel. Shared by the property page and the unit page. */
export default function HighlightCards({ cards }) {
  if (!cards?.length) return null
  return (
    <motion.div
      variants={stagger}
      initial="hidden"
      whileInView="show"
      viewport={inViewOnce}
      className="rounded-2xl border border-[var(--color-line)] bg-surface px-5 md:px-8"
    >
      {cards.map((c, i) => (
        <motion.div
          key={`${c.title ?? ''}-${i}`}
          variants={rise}
          className={`group flex items-start justify-between gap-4 rounded-xl py-3 transition-colors md:-mx-4 md:gap-6 md:px-4 md:py-6 duration-300 hover:bg-content/4 ${
            i > 0 ? 'border-t border-dashed border-[var(--color-line)]' : ''
          }`}
        >
          <div className="min-w-0">
            <h3 className="font-display text-[16px] font-bold tracking-[-0.01em] text-content md:text-[1.15rem] transition-colors duration-300 group-hover:text-accent">
              {c.title}
            </h3>
            <p className="mt-0.5 font-body text-[14px] leading-normal text-content/70 md:mt-1.5 md:text-[15px] md:leading-relaxed">
              {c.body}
            </p>
          </div>
          <span
            aria-hidden
            className={`grid size-9 shrink-0 place-items-center rounded-xl md:size-11 transition-transform duration-300 ease-brand group-hover:-translate-y-0.5 group-hover:scale-110 ${
              TILE_TONES[i % TILE_TONES.length]
            }`}
          >
            <HighlightIcon title={c.title} />
          </span>
        </motion.div>
      ))}
    </motion.div>
  )
}
