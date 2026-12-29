import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence } from 'motion/react'
import { useLoadFailed, useProperty, usePropertiesLoaded } from '../context/ContentContext'
import DataPending from '../components/DataPending'
import Lightbox from '../components/Lightbox'
import { useHead } from '../hooks/useHead'
import { propertyHead, brandedTitle } from '../lib/seo'
import { sized, srcSetFor } from '../lib/images'
import { scrollToElement } from '../lib/scrollToElement'
import { collectGroups, flattenGroups } from '../lib/propertyGallery'

// Photographs per page. A property holds well over a hundred; one page of them
// is a long scroll of decoding images, and a page of 24 is a screen or three.
const PAGE_SIZE = 24

/**
 * One photograph in the grid. The well shimmers until the picture has arrived,
 * and holds a 4:3 box so the columns do not jump as frames land and take their
 * real shape.
 */
function Shot({ image, onOpen, label }) {
  const [loaded, setLoaded] = useState(false)
  const ref = useRef(null)
  // A cached image can finish before React attaches onLoad.
  useEffect(() => {
    if (ref.current?.complete) setLoaded(true)
  }, [])
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className={`group mb-2 block w-full md:mb-4 break-inside-avoid overflow-hidden rounded-xl bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${loaded ? '' : 'image-shimmer aspect-[4/3]'}`}
    >
      <img
        ref={ref}
        src={sized(image.src, 'card')}
        srcSet={srcSetFor(image.src, 'card')}
        sizes="(min-width: 1536px) 25vw, (min-width: 1024px) 33vw, 50vw"
        alt=""
        loading="lazy"
        decoding="async"
        onLoad={() => setLoaded(true)}
        className={`h-auto w-full transition-[opacity,transform] duration-500 ease-brand group-hover:scale-[1.03] ${loaded ? 'opacity-100' : 'opacity-0'}`}
      />
    </button>
  )
}

/** The grid's loading state: the same columns, all shimmer. */
function GallerySkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading photographs" className="columns-2 gap-2 md:gap-4 lg:columns-3 2xl:columns-4">
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className={`image-shimmer mb-4 break-inside-avoid rounded-xl ${i % 3 === 1 ? 'aspect-[3/4]' : 'aspect-[4/3]'}`} />
      ))}
    </div>
  )
}

/** First, last, and a window around the current page, with gaps marked. */
function pageNumbers(page, pages) {
  const keep = new Set([1, pages, page - 1, page, page + 1])
  const out = []
  for (let n = 1; n <= pages; n++) {
    if (!keep.has(n)) continue
    if (out.length && n - out[out.length - 1] > 1) out.push('gap')
    out.push(n)
  }
  return out
}

export default function PropertyGalleryPage() {
  const { slug } = useParams()
  const property = useProperty(slug)
  const loaded = usePropertiesLoaded()
  const failed = useLoadFailed('properties')
  const groups = useMemo(() => collectGroups(property), [property])
  const [filter, setFilter] = useState('all')
  const [open, setOpen] = useState(null)
  const [params, setParams] = useSearchParams()
  const gridTop = useRef(null)

  const visibleGroups = filter === 'all' ? groups : groups.filter((g) => g.key === filter)
  // One flat list for the lightbox, so its arrows walk on past a page's end.
  const flat = useMemo(() => flattenGroups(visibleGroups), [visibleGroups])
  const pages = Math.max(1, Math.ceil(flat.length / PAGE_SIZE))
  // In the URL, so a page of photographs can be linked and Back lands on it.
  const page = Math.min(Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1), pages)
  const start = (page - 1) * PAGE_SIZE
  const slice = flat.slice(start, start + PAGE_SIZE)
  // Consecutive photographs of one group share a heading.
  const runs = slice.reduce((acc, image, i) => {
    const last = acc[acc.length - 1]
    if (last && last.key === image.groupKey) last.items.push({ image, index: start + i })
    else acc.push({ key: image.groupKey, label: image.groupLabel, items: [{ image, index: start + i }] })
    return acc
  }, [])

  const goTo = (n) => {
    setParams(n <= 1 ? {} : { page: String(n) }, { replace: false })
    // After the new page has rendered, so the target exists at its new height.
    requestAnimationFrame(() => gridTop.current && scrollToElement(gridTop.current, { offset: -120 }))
  }
  const chooseFilter = (key) => {
    setFilter(key)
    setParams({}, { replace: true })
  }
  const total = groups.reduce((n, g) => n + g.images.length, 0)

  const base = propertyHead(property)
  useHead(
    base
      ? {
          ...base,
          path: `/properties/${property.slug}/gallery`,
          title: brandedTitle(`${property.name} Photo Gallery`),
          description: `${total} photographs of ${property.name}${property.address ? `, ${property.address}` : ''} — site, buildings and units.`,
        }
      : undefined,
  )

  const close = useCallback(() => setOpen(null), [])
  const step = useCallback(
    (delta) => setOpen((i) => (i == null ? i : (((i + delta) % flat.length) + flat.length) % flat.length)),
    [flat.length],
  )

  if (failed) return <DataPending of="properties" />
  if (!loaded)
    return (
      <div className="min-h-[70vh] overflow-x-hidden bg-base px-gutter pt-32 md:pt-40">
        <div className="mx-auto max-w-[1560px]">
          <div className="image-shimmer h-10 w-72 rounded-lg" />
          <div className="mt-12">
            <GallerySkeleton />
          </div>
        </div>
      </div>
    )
  if (!property) return <Navigate to="/properties" replace />

  return (
    <div className="overflow-x-hidden bg-base text-content">
      <header data-band="light" className="px-gutter pb-4 pt-20 md:pb-12 md:pt-40">
        <div className="mx-auto max-w-[1560px]">
          <Link
            to={`/properties/${property.slug}`}
            className="group inline-flex min-h-11 items-center gap-3 font-body text-[12px] font-bold uppercase tracking-[0.16em] text-content/60 transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent"
          >
            <span aria-hidden className="transition-transform duration-300 group-hover:-translate-x-1">
              ←
            </span>
            {property.name}
          </Link>
          <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-1 md:mt-6 md:gap-4">
            <h1 className="max-w-[20ch] text-balance font-display font-bold uppercase leading-[1.03] tracking-tight [font-size:clamp(1.85rem,min(4.2vw,8dvh),3.4rem)]">
              {property.name} gallery
            </h1>
            <p className="font-body text-[14px] tabular-nums text-content/60">
              {total} {total === 1 ? 'photograph' : 'photographs'}
            </p>
          </div>

          {groups.length > 1 && (
            <div
              role="group"
              aria-label="Filter photographs"
              className="-mx-gutter mt-4 flex snap-x scroll-px-gutter md:mt-8 gap-2 overflow-x-auto px-gutter pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0"
            >
              {[{ key: 'all', label: 'All', count: total }, ...groups.map((g) => ({ ...g, count: g.images.length }))].map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => chooseFilter(g.key)}
                  aria-pressed={filter === g.key}
                  className={`min-h-11 shrink-0 snap-start rounded-full border px-5 font-body text-[13px] font-bold transition-colors ${
                    filter === g.key ? 'border-accent bg-accent text-white dark:text-void' : 'border-content/20 hover:border-content/50'
                  }`}
                >
                  {g.label} <span className="font-normal tabular-nums opacity-70">{g.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div ref={gridTop} data-band="light" className="bg-surface-alt px-gutter py-5 md:py-14">
        <div className="mx-auto max-w-[1560px]">
          {total === 0 ? (
            <p className="py-16 text-center font-body text-content/60">Photographs of {property.name} are on the way.</p>
          ) : (
            runs.map((run, r) => (
              <section key={`${run.key}-${r}`} className="mb-5 last:mb-0 md:mb-14" aria-labelledby={`gallery-${run.key}-${r}`}>
                <div className="mb-3 flex items-center gap-4 md:mb-6">
                  <span aria-hidden className="h-px w-10 shrink-0 bg-accent" />
                  <h2 id={`gallery-${run.key}-${r}`} className="eyebrow font-body text-[13px] text-content/70">
                    {run.label}
                  </h2>
                </div>
                {/* CSS columns rather than a grid: site shots, portrait unit
                    frames and wide aerials sit together without cropping. */}
                <div className="columns-2 gap-2 md:gap-4 lg:columns-3 2xl:columns-4">
                  {run.items.map(({ image, index }) => (
                    <Shot
                      key={image.src}
                      image={image}
                      onOpen={() => setOpen(index)}
                      label={`Open photograph ${index + 1} of ${flat.length}${image.alt ? `: ${image.alt}` : ''}`}
                    />
                  ))}
                </div>
              </section>
            ))
          )}

          {pages > 1 && (
            <nav aria-label="Gallery pages" className="mt-4 flex flex-wrap items-center justify-center gap-2 md:mt-12">
              <button
                type="button"
                disabled={page === 1}
                onClick={() => goTo(page - 1)}
                className="min-h-11 rounded-full border border-content/20 px-4 font-body text-[13px] md:px-5 font-bold transition-colors hover:border-content/50 disabled:opacity-30"
              >
                ←<span className="max-md:sr-only"> Prev</span>
              </button>
              {pageNumbers(page, pages).map((n, i) =>
                n === 'gap' ? (
                  <span key={`gap-${i}`} aria-hidden className="px-1 text-content/40">
                    …
                  </span>
                ) : (
                  <button
                    key={n}
                    type="button"
                    onClick={() => goTo(n)}
                    aria-label={`Page ${n}`}
                    aria-current={n === page ? 'page' : undefined}
                    className={`size-11 rounded-full border font-body text-[13px] font-bold tabular-nums transition-colors ${
                      n === page ? 'border-accent bg-accent text-white dark:text-void' : 'border-content/20 hover:border-content/50'
                    }`}
                  >
                    {n}
                  </button>
                ),
              )}
              <button
                type="button"
                disabled={page === pages}
                onClick={() => goTo(page + 1)}
                className="min-h-11 rounded-full border border-content/20 px-4 font-body text-[13px] md:px-5 font-bold transition-colors hover:border-content/50 disabled:opacity-30"
              >
                <span className="max-md:sr-only">Next </span>→
              </button>
              <p className="basis-full text-center font-body text-[12px] tabular-nums text-content/60">
                Photographs {start + 1}–{start + slice.length} of {flat.length}
              </p>
            </nav>
          )}
        </div>
      </div>

      <AnimatePresence>
        {open != null && flat[open] && (
          <Lightbox images={flat} index={open} onClose={close} onStep={step} />
        )}
      </AnimatePresence>
    </div>
  )
}
