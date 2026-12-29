import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence } from 'motion/react'
import Lightbox from './Lightbox'
import { photoRows } from '../lib/photoRows'
import { sized, srcSetFor } from '../lib/images'

// Tiles on the page. The rest are in the full-screen viewer, behind "+3".
const TILES = 5

/**
 * A unit's photographs, each shown whole at its own shape.
 *
 * They are a mix of upright phone shots (2:3) and wide ones (3:2). One frame
 * for both leaves the upright ones as a strip between two blurred bars, so
 * from `md` up they are set in rows instead: every photograph in a row is the
 * same height and as wide as its shape asks. On a phone they are a strip to
 * swipe. Either way a tap opens the full-screen viewer.
 */
export default function UnitPhotos({ images, title }) {
  // Width over height, by address. A photograph that fails is dropped.
  const [shapes, setShapes] = useState({})
  const [open, setOpen] = useState(null)
  const signature = images.join('\u0000')

  useEffect(() => {
    let live = true
    setOpen(null)
    for (const src of signature.split('\u0000').slice(0, TILES)) {
      const probe = new Image()
      const done = (shape) => live && setShapes((known) => ({ ...known, [src]: shape }))
      probe.onload = () => done(probe.naturalWidth / probe.naturalHeight || 1.5)
      probe.onerror = () => done(null)
      probe.src = sized(src, 'thumb')
    }
    return () => {
      live = false
    }
  }, [signature])

  const close = useCallback(() => setOpen(null), [])
  const kept = images.filter((src) => shapes[src] !== null)
  const count = kept.length
  const step = useCallback((d) => setOpen((i) => (i + d + count) % count), [count])

  if (!count) return null
  const tiles = kept.slice(0, TILES).map((src, index) => ({ src, index, shape: Math.min(Math.max(shapes[src] ?? 1.5, 0.6), 2) }))
  const ready = tiles.every(({ src }) => shapes[src])
  const rest = count - tiles.length

  const tile = ({ src, index }, className, style, sizes) => (
    <button
      key={src}
      type="button"
      onClick={() => setOpen(index)}
      aria-label={`Open photograph ${index + 1} of ${count} full screen`}
      style={style}
      className={`group relative min-w-0 overflow-hidden rounded-xl bg-white/10 shadow-[0_24px_60px_-36px_rgba(0,0,0,0.9)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:rounded-2xl ${className}`}
    >
      <img
        src={sized(src, 'card')}
        srcSet={srcSetFor(src, 'card')}
        sizes={sizes}
        alt={`${title}, photograph ${index + 1}`}
        decoding="async"
        className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.03]"
      />
      {rest > 0 && index === tiles.length - 1 && (
        <span className="absolute inset-0 grid place-items-center bg-void/60 font-display text-2xl font-bold text-white">+{rest}</span>
      )}
    </button>
  )

  const single = count === 1
  const rows = photoRows(tiles)
  // The rows' height together, for a width of 1.
  const tall = rows.reduce((sum, row) => sum + 1 / row.reduce((width, t) => width + t.shape, 0), 0)
  return (
    <div>
      {!ready ? (
        <div className="image-shimmer aspect-[4/3] w-full rounded-2xl bg-white/10" />
      ) : (
        <>
          {/* Phone: one height, so the strip never jumps as it is swiped, and
              the next photograph always shows at the edge. */}
          <div
            data-photo-strip
            className="-mx-gutter flex snap-x snap-mandatory gap-2 overflow-x-auto px-gutter [scroll-padding-inline:var(--spacing-gutter)] [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden"
          >
            {tiles.map((t) =>
              tile(
                t,
                'shrink-0 snap-start',
                single
                  ? { width: '100%', aspectRatio: Math.max(t.shape, 0.9) }
                  : { height: '17rem', width: `min(86%, ${17 * t.shape}rem)` },
                '86vw',
              ),
            )}
          </div>

          {/* As wide as keeps every row together within about half the
              screen's height, so the whole set is in view beside the title. */}
          <div className="hidden flex-col gap-2.5 md:flex lg:ml-auto" style={{ maxWidth: `min(100%, max(17rem, ${Math.round((rows.length > 1 ? 52 : 60) / tall)}svh))` }}>
            {rows.map((row) => (
              <div key={row[0].src} className="flex w-full gap-2.5">
                {row.map((t) => tile(t, '', { flex: `${t.shape * 100} 1 0%`, aspectRatio: t.shape }, '(min-width: 1024px) 40rem, 90vw'))}
              </div>
            ))}
          </div>
        </>
      )}

      {count > 1 && (
        <button
          type="button"
          onClick={() => setOpen(0)}
          className="mt-1 flex min-h-11 w-fit items-center lg:ml-auto font-body text-[13px] font-bold text-white/80 underline decoration-white/30 underline-offset-4 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          View all {count} photos
        </button>
      )}

      {/* In the body: the hero's entrance animation leaves a transform behind,
          and a fixed box inside a transformed one is not fixed to the screen. */}
      {createPortal(
        <AnimatePresence>
          {open != null && kept[open] && (
            <Lightbox images={kept.map((src, i) => ({ src, caption: title, alt: `${title}, photograph ${i + 1}` }))} index={open} onClose={close} onStep={step} />
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  )
}
