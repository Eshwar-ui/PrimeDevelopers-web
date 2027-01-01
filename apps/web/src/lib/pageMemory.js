// What a page looked like on each history entry: where it was scrolled, how many
// cards were open, which tab was chosen. Back, Forward and a refresh read it, so
// a list is found as it was left. Kept for this browser tab only.
//
// Keyed by React Router's `location.key`, which the router stores in the history
// entry, so it survives a refresh.
const KEEP = 60
const STORE = 'prime:pages'
const entries = new Map()

export const recall = (key, name) => entries.get(key)?.[name]

export function remember(key, name, value) {
  const entry = { ...entries.get(key), [name]: value }
  // Deleted first, so the entry used last is the last to be dropped.
  entries.delete(key)
  entries.set(key, entry)
  while (entries.size > KEEP) entries.delete(entries.keys().next().value)
}

export function savePages(storage) {
  try {
    storage.setItem(STORE, JSON.stringify([...entries]))
  } catch {
    // Storage is full or switched off: Back still works until a refresh.
  }
}

/**
 * `navigation` is the browser's word for how this document was opened. A typed
 * address starts at the top: the first page of every visit has the key "default",
 * so an earlier visit's place would otherwise be given to it.
 */
export function loadPages(storage, navigation) {
  try {
    const saved = JSON.parse(storage.getItem(STORE) ?? '[]')
    for (const [key, entry] of saved) if (navigation !== 'navigate' || key !== 'default') entries.set(key, entry)
  } catch {
    // Nothing usable was saved.
  }
}
