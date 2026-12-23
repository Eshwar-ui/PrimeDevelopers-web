import { useState } from 'react'
import { useContentRefetch, useLoadFailed } from '../context/ContentContext'

/**
 * What stands in for content that has not arrived. Quiet while it is on its way;
 * once every retry has failed it says so, with a way to ask again. Never "none
 * found", which would be a claim about the data.
 *
 * `of` is 'properties' or 'news'.
 */
export default function DataPending({ of, className = 'min-h-[70vh] bg-base', children = null }) {
  const failed = useLoadFailed(of)
  const refetch = useContentRefetch()
  const [asking, setAsking] = useState(false)
  if (!failed && !asking) {
    return (
      <div className={className} aria-busy="true">
        <span role="status" className="sr-only">
          Loading
        </span>
        {children}
      </div>
    )
  }
  const what = of === 'news' ? 'the articles' : 'the properties'
  return (
    <section data-band="light" className={`flex flex-col items-center justify-center gap-5 px-6 py-24 text-center ${className}`}>
      <h1 className="font-display text-3xl font-bold tracking-[-0.01em] text-content">We couldn&apos;t load {what}</h1>
      <p role="status" className="max-w-[44ch] font-body text-[15px] leading-relaxed text-content/70">
        {asking ? 'Trying again…' : 'Check your connection and try again. Nothing is wrong with the link you followed.'}
      </p>
      <button
        type="button"
        disabled={asking}
        onClick={() => {
          setAsking(true)
          refetch()
            .catch(() => {})
            .finally(() => setAsking(false))
        }}
        className="inline-flex min-h-12 cursor-pointer items-center rounded-full bg-accent px-7 font-body text-[14px] font-semibold uppercase tracking-[0.1em] text-white transition-opacity duration-300 hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-accent disabled:cursor-default disabled:opacity-60 dark:text-void"
      >
        Try again
      </button>
    </section>
  )
}
