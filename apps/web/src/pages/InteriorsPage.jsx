import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { useGSAP } from '@gsap/react'
import { dealCards } from '../lib/reveal'
import { useSection } from '../context/ContentContext'
import ArrowRight from '../components/ArrowRight'
import CustomSelect from '../components/CustomSelect'
import { TIERS, tierMeta } from '../lib/interiors'
import { sized } from '../lib/images'

gsap.registerPlugin(ScrollTrigger)

const SORTS = [
  { id: 'default', label: 'Featured' },
  { id: 'price-asc', label: 'Price: Low to High' },
  { id: 'price-desc', label: 'Price: High to Low' },
]

const parsePrice = (value) => {
  const n = Number(String(value ?? '').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) ? n : 0
}

export default function InteriorsPage() {
  // Rendered as stored. This used to sniff the saved strings — replacing the
  // heading when it matched /^finish your space/i and the paragraph when it
  // started with "Three tiers of interior finish-outs" — which made the CMS
  // quietly untrustworthy: an editor typing either of those watched their copy
  // be discarded with nothing to explain it, and the two tests disagreeing is
  // exactly why this page could show a replaced heading above an unreplaced
  // paragraph. Copy belongs in the CMS and in DEFAULTS, not in a regex here.
  const { heading: title, paragraph: description, heroImage, options = [] } = useSection('interiors_page')
  const [tier, setTier] = useState('All')
  const [category, setCategory] = useState('All')
  const [sort, setSort] = useState('default')
  const scope = useRef(null)

  const categories = ['All', ...new Set(options.map((o) => o.category).filter(Boolean))]

  const visible = useMemo(() => {
    let list = options.filter((o) => (tier === 'All' || o.tier === tier) && (category === 'All' || o.category === category))
    if (sort === 'price-asc') list = [...list].sort((a, b) => parsePrice(a.pricePerSqft) - parsePrice(b.pricePerSqft))
    if (sort === 'price-desc') list = [...list].sort((a, b) => parsePrice(b.pricePerSqft) - parsePrice(a.pricePerSqft))
    return list
  }, [options, tier, category, sort])

  useGSAP(
    () => {
      // The homepage's card entrance, row by row as the catalogue scrolls.
      const deal = dealCards(scope.current?.querySelectorAll('[data-catalog-card]'))
      return () => deal?.kill()
    },
    { scope, dependencies: [visible.map((o) => o.slug).join(',')] }
  )

  if (options.length === 0) {
    return (
      <div className="bg-base text-content">
        <section data-band="light" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 px-gutter text-center">
          <h1 className="font-display text-3xl font-bold text-content">The catalog is being put together</h1>
          <p className="max-w-md font-body text-content/60">Check back soon, or talk to us directly about interior finishes.</p>
          <Link to="/contact?source=interiors" className="font-body text-sm font-semibold text-accent underline underline-offset-4">Talk to us</Link>
        </section>
      </div>
    )
  }

  return (
    <div ref={scope} className="overflow-x-hidden bg-base text-content">
      <section className="relative overflow-hidden bg-void px-gutter text-white md:min-h-[36rem]">
        <div aria-hidden="true" className="bleed-fill">
          <img
            src={sized(heroImage || '/images/expertise/interiors.webp', 'full')}
            alt=""
            fetchPriority="high"
            className="h-full w-full object-cover"
          />
          <div className="absolute inset-0 bg-[linear-gradient(100deg,#0c151b_0%,rgba(12,21,27,.88)_32%,rgba(12,21,27,.35)_68%,rgba(12,21,27,.2)_100%)]" />
          <div className="absolute inset-0 bg-[linear-gradient(0deg,rgba(12,21,27,.6)_0%,transparent_55%)]" />
        </div>
        <div className="relative mx-auto flex min-h-[19rem] w-full max-w-[1360px] flex-col justify-end pb-6 pt-24 md:min-h-[36rem] md:pb-20 md:pt-40">
          <div className="min-w-0 max-w-[42rem]">
            <p className="font-body text-[12px] font-bold uppercase tracking-[0.22em] text-accent-soft">Interiors</p>
            <h1 className="mt-2.5 md:mt-5 max-w-[16ch] break-words text-balance font-display font-bold uppercase leading-[0.98] tracking-[-0.04em] text-[clamp(2.1rem,5.5vw,4.6rem)]">{title}</h1>
            <p className="mt-3 max-w-[56ch] font-body max-md:text-[15px] max-md:leading-[1.55] md:mt-6 text-base leading-[1.75] text-white/70">{description}</p>
            <Link
              to="/enterprise/interiors/gallery"
              className="mt-4 inline-flex min-h-11 w-full items-center md:mt-8 justify-center gap-2 rounded-full border border-white/30 px-5 font-body text-[13px] font-bold transition-colors hover:border-white hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white md:w-auto"
            >
              View gallery
              <ArrowRight className="size-4 shrink-0" />
            </Link>
          </div>
        </div>
      </section>

      <section data-band="light" className="bg-surface-alt px-gutter py-5 md:py-14">
        <div className="mx-auto max-w-[1360px]">
          <div className="flex flex-col gap-3 border-b border-line pb-4 md:gap-4 md:pb-8 lg:flex-row lg:items-center lg:justify-between">
            <div className="-mx-gutter flex snap-x scroll-px-gutter gap-2 overflow-x-auto px-gutter pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0" role="group" aria-label="Filter by tier">
              {['All', ...TIERS].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTier(t)}
                  aria-pressed={tier === t}
                  className={`min-h-11 shrink-0 snap-start rounded-full border px-5 font-body text-[13px] font-bold transition-colors ${
                    tier === t ? 'border-accent bg-accent text-white dark:text-void' : 'border-content/20 hover:border-content/50'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="grid w-full grid-cols-2 gap-2 *:min-w-0 md:gap-3 lg:w-[25.75rem] lg:shrink-0 lg:grid-cols-[12rem_13rem] lg:items-center">
              {categories.length > 2 && (
                <CustomSelect
                  label="Filter by category"
                  value={category}
                  onChange={setCategory}
                  options={categories.map((item) => ({
                    value: item,
                    label: item === 'All' ? 'All categories' : item,
                  }))}
                />
              )}
              <CustomSelect
                label="Sort finish options"
                value={sort}
                onChange={setSort}
                options={SORTS.map((item) => ({ value: item.id, label: item.label }))}
              />
            </div>
          </div>

          {visible.length > 0 ? (
            <div className="mt-4 grid grid-cols-2 gap-3 md:mt-10 md:gap-6 lg:grid-cols-3">
              {visible.map((option) => (
                <Link
                  key={option.slug}
                  data-catalog-card
                  to={`/enterprise/interiors/${option.slug}`}
                  className="group flex flex-col overflow-hidden rounded-panel border border-accent/45 bg-surface transition-[border-color,box-shadow] duration-500 ease-brand hover:border-accent/75 hover:shadow-[0_36px_80px_-52px_rgba(0,0,0,0.85)]"
                >
                  <div className="relative aspect-[4/3] overflow-hidden bg-surface-alt">
                    {option.thumbnail && (
                      <img
                        src={sized(option.thumbnail, 'card')}
                        alt={option.name}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-brand group-hover:scale-[1.04]"
                      />
                    )}
                    <span className={`absolute left-2 top-2 inline-flex items-center rounded-full px-2 py-0.5 font-body text-[10px] md:left-4 md:top-4 md:px-3 md:py-1 md:text-[11px] font-bold uppercase tracking-[0.08em] ${tierMeta(option.tier).chip}`}>
                      {option.tier}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-0.5 px-3 py-2.5 md:gap-1.5 md:p-5">
                    <h3 className="font-display text-[15px] font-bold leading-tight text-content md:text-lg">{option.name}</h3>
                    {option.pricePerSqft && (
                      <p className="font-body text-[13px] text-content/70">
                        <span className="font-bold text-content">${option.pricePerSqft}</span> / sq ft
                      </p>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          ) : (
            <div className="py-20 text-center">
              <p className="font-display text-xl font-semibold">No options match this filter.</p>
              <button
                type="button"
                onClick={() => { setTier('All'); setCategory('All') }}
                className="mt-4 font-body text-sm font-semibold text-accent underline underline-offset-4"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  )
}
