import { ScrollTrigger } from 'gsap/ScrollTrigger'

/**
 * Tells ScrollTrigger the page has changed height, once the browser has laid
 * the change out. Every fold, "Read more" and "Show all" goes through here:
 * the scrubbed scenes below measure the document, and would otherwise keep
 * firing at the positions they had before the text above them opened.
 */
export function layoutChanged() {
  requestAnimationFrame(() => ScrollTrigger.refresh())
}
