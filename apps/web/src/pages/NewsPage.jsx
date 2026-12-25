import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { useSection, useNews, useNewsLoaded } from '../context/ContentContext'
import DataPending from '../components/DataPending'
import MaskedHeading from '../components/MaskedHeading'
import { sized } from '../lib/images'
import { rise, stagger } from '../lib/motion'
import { formatDate, postView } from '../lib/posts'
import NewsCard from '../components/NewsCard'

const Arrow = () => <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>

export default function NewsPage() {
  const p = useSection('news_page')
  const posts = useNews().map(postView)
  const loaded = useNewsLoaded()
  const [featured, ...articles] = posts

  return (
    <div>
      <section id="news-hero" data-band="light" className="bg-base px-6 pb-4 pt-24 text-center md:px-12 md:pb-16 md:pt-40">
        <motion.div variants={stagger} initial="hidden" animate="show">
          {p.heroEyebrow && <motion.span variants={rise} className="block font-body text-[14px] uppercase tracking-[0.14em] text-accent">{p.heroEyebrow}</motion.span>}
          <h1 className="mx-auto mt-3 max-w-[18ch] md:mt-5 font-display font-bold uppercase leading-[1.03] tracking-tight text-content [font-size:clamp(1.85rem,min(4.2vw,8dvh),3.4rem)]">
            <MaskedHeading text={p.heroHeading} accentClass="italic text-accent" />
          </h1>
          {p.heroParagraph && <motion.p variants={rise} className="mx-auto mt-3 max-w-[40rem] md:mt-7 font-body text-[15px] leading-relaxed text-content/70">{p.heroParagraph}</motion.p>}
        </motion.div>
      </section>

      <section data-band="light" className="bg-base px-6 pb-section pt-4 md:px-12 md:pb-36 md:pt-12">
        <div className="mx-auto max-w-[1560px]">
          {!loaded ? (
            <DataPending of="news" className="min-h-[28rem]" />
          ) : !featured ? (
            <div className="mt-14 border-y border-line py-20 text-center">
              <h2 className="font-display text-2xl font-bold text-content">No articles found</h2>
              <p className="mt-3 font-body text-[15px] text-content/60">Try a different title, topic, or keyword.</p>
            </div>
          ) : (
            <>
              <Link to={`/news/${featured.slug}`} className="group grid overflow-hidden rounded-[1.75rem] bg-void text-white md:min-h-[28rem] lg:grid-cols-[0.88fr_1.12fr]">
                <div className="flex flex-col justify-center px-5 py-5 md:px-12 md:py-12 lg:px-14">
                  <span className="font-body text-[11px] font-bold uppercase tracking-[0.14em] text-accent-soft">{featured.category}</span>
                  <h2 className="mt-2 max-w-[18ch] text-balance font-display text-[1.6rem] max-md:max-w-none md:mt-5 md:text-[clamp(2rem,3.5vw,3.8rem)] font-bold leading-[1.02] tracking-[-0.035em]">{featured.title}</h2>
                  {featured.excerpt && <p className="mt-2.5 max-w-[58ch] font-body text-[15px] leading-[1.55] text-white/66 max-md:line-clamp-3 md:mt-6 md:leading-[1.7]">{featured.excerpt}</p>}
                  <div className="mt-3 flex flex-wrap items-center gap-3 font-body text-[12px] text-white/52 md:mt-6">
                    {formatDate(featured.publishedAt) && <time dateTime={featured.publishedAt}>{formatDate(featured.publishedAt)}</time>}
                    <span aria-hidden>•</span><span>{featured.readingTime}</span>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-3 font-body text-[13px] font-bold text-accent-soft md:mt-8">Read full article <Arrow /></span>
                </div>
                <div className="relative min-h-[10rem] overflow-hidden bg-carbon max-md:order-first md:min-h-[20rem] lg:min-h-full">
                  {featured.coverImage && <img src={sized(featured.coverImage, 'full')} alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.035]" />}
                </div>
              </Link>

              {articles.length > 0 && (
                <div data-deal className="mt-3 grid grid-cols-1 gap-3 md:mt-10 md:gap-5 md:grid-cols-2 lg:grid-cols-3">
                  {articles.map((post) => (
                    <NewsCard key={post.slug} post={post} />
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  )
}