import { useEffect, useRef } from 'react'
import { motion } from 'motion/react'
import { useScrollLock } from '../hooks/useScrollLock'
import { sized } from '../lib/images'

// Same chrome as the info page's lightbox, but the photograph is fitted to
// the viewport: these are photos to look at, not plans to read the small
// print on.
export default function Lightbox({ images, index, onClose, onStep }) {
  const dialog = useRef(null)
  const dragX = useRef(null)
  const image = images[index]
  useScrollLock()

  useEffect(() => {
    dialog.current?.focus()
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
      if (event.key === 'ArrowRight') onStep(1)
      if (event.key === 'ArrowLeft') onStep(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, onStep])

  // Warm the neighbours so an arrow press paints at once.
  useEffect(() => {
    for (const d of [1, -1]) {
      const next = images[(index + d + images.length) % images.length]
      if (next) new Image().src = sized(next.src, 'full')
    }
  }, [images, index])

  const btn =
    'grid size-11 place-items-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
      data-lenis-prevent
      className="fixed inset-0 z-[100] flex flex-col overscroll-contain bg-charcoal/95 backdrop-blur-sm"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={image.alt || image.caption}
        tabIndex={-1}
        className="flex min-h-0 flex-1 flex-col outline-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-4 px-4 pb-3 pt-[max(1rem,env(safe-area-inset-top))] sm:px-6">
          <p className="min-w-0 font-body text-[13px] uppercase tracking-[0.18em] text-white/70">
            <span className="block truncate">{image.caption}</span>
          </p>
          <div className="flex shrink-0 items-center gap-2">
            <span className="font-body text-[13px] tabular-nums text-white/50">
              {index + 1} / {images.length}
            </span>
            <button type="button" onClick={onClose} aria-label="Close" className={btn}>
              <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        </div>

        <div
          className="relative flex min-h-0 flex-1 items-center justify-center px-4 sm:px-20"
          onMouseDown={(event) => event.target === event.currentTarget && onClose()}
          onTouchStart={(e) => {
            dragX.current = e.touches[0].clientX
          }}
          onTouchEnd={(e) => {
            if (dragX.current == null) return
            const dx = e.changedTouches[0].clientX - dragX.current
            dragX.current = null
            if (Math.abs(dx) >= 40) onStep(dx < 0 ? 1 : -1)
          }}
        >
          <img
            key={image.src}
            src={sized(image.src, 'full')}
            alt={image.alt}
            className="max-h-full max-w-full rounded-lg object-contain"
          />
          {images.length > 1 &&
            [
              { d: -1, label: 'Previous photograph', path: 'M15 5l-7 7 7 7', side: 'left-3 sm:left-5' },
              { d: 1, label: 'Next photograph', path: 'M9 5l7 7-7 7', side: 'right-3 sm:right-5' },
            ].map(({ d, label, path, side }) => (
              <button
                key={label}
                type="button"
                onClick={() => onStep(d)}
                aria-label={label}
                className={`absolute top-1/2 hidden -translate-y-1/2 border border-white/20 bg-black/30 sm:grid ${side} ${btn}`}
              >
                <svg viewBox="0 0 24 24" aria-hidden className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d={path} />
                </svg>
              </button>
            ))}
        </div>

        <p className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 text-center font-body text-[12px] text-white/45 sm:hidden">
          Swipe for more
        </p>
        <div className="hidden h-4 shrink-0 sm:block" />
      </div>
    </motion.div>
  )
}
