import { useEffect, useRef, useState } from 'react'

/**
 * A Google map that is only fetched when the reader is nearly at it.
 *
 * `loading="lazy"` alone is not enough: Chrome starts a lazy iframe up to a few
 * thousand pixels early, so on /contact and the unit pages a phone downloaded some
 * 350 KB of Google's scripts while the page was still opening, for a map most
 * visitors never scroll to.
 */
export default function MapEmbed({ query, zoom, title, className }) {
  const ref = useRef(null)
  const [near, setNear] = useState(false)

  useEffect(() => {
    if (near) return
    const observer = new IntersectionObserver(([entry]) => entry.isIntersecting && setNear(true), { rootMargin: '300px 0px' })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [near])

  if (!near) return <div ref={ref} aria-hidden="true" className={className} />
  return (
    <iframe
      title={title}
      src={`https://www.google.com/maps?q=${encodeURIComponent(query)}${zoom ? `&z=${zoom}` : ''}&output=embed`}
      className={className}
      referrerPolicy="no-referrer-when-downgrade"
    />
  )
}
