/**
 * One more try for a resized image that failed to load.
 *
 * Images come from /api/img/... through CloudFront. When a size has never been made,
 * the resizer behind it can be busy and answer 503, or a phone connection drops
 * mid-download; either way the browser shows a broken image until the page is
 * reloaded. Asking again a few seconds later almost always succeeds.
 *
 * `retry=1` changes the URL, so the browser fetches it again, but CloudFront's cache
 * key holds only `width` and `quality`, so the retry is still served from the same
 * cache entry and never costs an extra resize.
 */
const RESIZED = /\/api\/img\//
const MARK = 'retry=1'

/** The URL to try again, or null when it is not a resized image or was already retried. */
export function retrySrc(url) {
  if (!url || !RESIZED.test(url) || url.includes(MARK)) return null
  return `${url}${url.includes('?') ? '&' : '?'}${MARK}`
}

/** A srcset with every candidate marked for retry, descriptors kept. */
export function retrySrcset(srcset) {
  if (!srcset) return srcset
  return srcset
    .split(',')
    .map((candidate) => {
      const [url, ...descriptor] = candidate.trim().split(/\s+/)
      return [retrySrc(url) ?? url, ...descriptor].join(' ')
    })
    .join(', ')
}

export const RETRY_DELAY_MS = 3000

/**
 * Retry failed resized images anywhere on the page, once each. One listener on the
 * document in the capture phase, because `error` does not bubble. Returns the cleanup.
 */
export function installImageRetry(doc = document) {
  const onError = (event) => {
    const img = event.target
    if (!img || img.tagName !== 'IMG' || img.dataset.retried) return
    const src = retrySrc(img.currentSrc || img.src)
    if (!src) return
    img.dataset.retried = '1'
    setTimeout(() => {
      if (img.srcset) img.srcset = retrySrcset(img.srcset)
      img.src = retrySrc(img.src) ?? img.src
    }, RETRY_DELAY_MS)
  }
  doc.addEventListener('error', onError, true)
  return () => doc.removeEventListener('error', onError, true)
}
