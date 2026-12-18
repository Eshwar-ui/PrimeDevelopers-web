import { sized } from './images'
import { getUnitImages } from './units'

/**
 * Warm the photograph each unit's card opens on, one at a time and in the
 * background, so tapping a unit shows its picture straight away instead of
 * the previous unit's until the new one arrives.
 *
 * One request at a time on purpose: a cold resize costs the API a second or
 * so, and the resizer turns a burst into 429s (120 a minute). CloudFront
 * keeps each result, so this mostly costs the first visitor of the day.
 * Returns a cancel function, for an effect's cleanup.
 */
export function preloadUnitImages(units = [], limit = 24) {
  if (typeof window === 'undefined') return () => {}
  const queue = []
  for (const unit of units) {
    const first = getUnitImages(unit)[0]
    if (first) queue.push(sized(first, 'card'), sized(first, 'thumb'))
    if (queue.length >= limit * 2) break
  }
  let cancelled = false
  let timer = null
  const next = () => {
    if (cancelled || queue.length === 0) return
    const img = new Image()
    img.decoding = 'async'
    img.onload = img.onerror = () => {
      timer = window.setTimeout(next, 50)
    }
    img.src = queue.shift()
  }
  // After the plan's own first paint, not during it.
  timer = window.setTimeout(next, 400)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}
