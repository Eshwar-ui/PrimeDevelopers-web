/**
 * The element id a `#hash` names: "#site%20plan" → "site plan".
 *
 * A stray "%" (a link cut short, or "#50%") is not valid encoding, and
 * decodeURIComponent throws on it. Thrown from an effect that takes the whole
 * page down, so such a hash is used as it is written: it matches nothing, and
 * the page simply opens at the top.
 */
export function hashId(hash) {
  const id = (hash || '').replace(/^#/, '')
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}
