import { hashId } from './hashId'
import { layoutChanged } from './layoutChanged'

/**
 * Reading mode: on a phone, every page as a list of its own headings, each of
 * which opens in place.
 *
 * It works on the rendered page rather than in the page components, the way
 * SectionRevealController does, because it has to treat some thirty templates
 * the same way and a page that forgot to opt in would be the one long page
 * left. A section says otherwise with an attribute:
 *
 *   data-fold="off"          never folded (a form that is the whole page)
 *   data-fold-part           the unit to fold is this block, not the section
 *                            around it (a chapter of an article, an FAQ topic)
 *   data-fold-part="self"    listed, but it already opens and closes itself
 *   data-fold-title="Map"    what to call it, where the heading is not enough
 *
 * A folded section is hidden by an attribute and stays in the document, so a
 * search engine and a link into the middle of the page still find it.
 */

export const PHONE = '(max-width: 767.98px)'
const KEY = 'prime:reading-mode'
/** Folding less than this saves nothing: the row that replaces it is 56px. */
const MIN_HEIGHT = 150

export function savedReadingMode() {
  try {
    return localStorage.getItem(KEY) === 'on'
  } catch {
    return false
  }
}

export function saveReadingMode(on) {
  try {
    if (on) localStorage.setItem(KEY, 'on')
    else localStorage.removeItem(KEY)
  } catch {
    /* private browsing: it holds for this visit */
  }
}

const titleOf = (el) => {
  const heading = el.querySelector('h2, h3')
  const text = el.dataset.foldTitle || heading?.getAttribute('aria-label') || heading?.textContent || ''
  return text.replace(/\s+/g, ' ').trim()
}

/** The page's sections in order, as `{ el, title, self, part }`. The one with the h1 is the page's own title, not a section. */
export function pageSections(root = document.querySelector('main')) {
  if (!root) return []
  const found = []
  const add = (el, part) => {
    const title = titleOf(el)
    if (title) found.push({ el, title, part, self: el.dataset.foldPart === 'self' })
  }
  for (const section of root.querySelectorAll('section')) {
    if (section.dataset.foldPart != null || section.parentElement?.closest('main section')) continue
    const parts = section.querySelectorAll('[data-fold-part]')
    if (parts.length) parts.forEach((part) => add(part, true))
    else if (!section.querySelector('h1')) add(section, false)
  }
  return found
}

/* target → its row, and back. Rows are plain buttons placed before the section
   they stand for, so the section itself is untouched while it is open. */
const rowFor = new Map()

const CHEVRON =
  '<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="size-4 shrink-0 text-accent transition-transform duration-200 group-aria-expanded:rotate-180"><path d="m3.5 6 4.5 4.5L12.5 6"/></svg>'

function setOpen(el, open) {
  const row = rowFor.get(el)
  if (!row) return
  row.setAttribute('aria-expanded', String(open))
  if (open) delete el.dataset.folded
  else el.dataset.folded = 'true'
}

function makeRow({ el, title, part }) {
  const row = document.createElement('button')
  row.type = 'button'
  row.dataset.foldRow = ''
  // On the page's own ground, which is what tells the header its colour.
  if (!part) row.dataset.band = 'light'
  row.className = `group flex min-h-14 w-full items-center justify-between gap-4 border-t border-line py-2.5 text-left font-display text-[16px] font-bold leading-snug text-content focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent md:hidden ${
    part ? '' : 'bg-base px-gutter'
  }`
  const label = document.createElement('span')
  label.className = 'line-clamp-2 min-w-0'
  label.textContent = title
  row.append(label)
  row.insertAdjacentHTML('beforeend', CHEVRON)
  row.addEventListener('click', () => {
    setOpen(el, row.getAttribute('aria-expanded') !== 'true')
    layoutChanged()
  })
  return row
}

/** What a link points at: the section named by the address bar stays open. */
const isLinkedTo = (el) => {
  const id = hashId(window.location.hash)
  const target = id && document.getElementById(id)
  return Boolean(target && (el === target || el.contains(target)))
}

/** Folds whatever is not folded yet. Safe to call on every change of the page. */
export function foldPage() {
  // A section the page has since dropped leaves its row behind.
  for (const [el, row] of rowFor) {
    if (el.isConnected) continue
    row.remove()
    rowFor.delete(el)
  }
  let changed = false
  for (const section of pageSections()) {
    const { el, self } = section
    if (self || el.dataset.fold === 'off' || rowFor.has(el) || el.offsetHeight < MIN_HEIGHT) continue
    const row = makeRow(section)
    // Off the paragraph above it, where a run of rows starts mid-article.
    if (section.part && !rowFor.has(el.previousElementSibling)) row.classList.add('mt-4')
    el.before(row)
    rowFor.set(el, row)
    setOpen(el, isLinkedTo(el))
    changed = true
  }
  if (changed) layoutChanged()
}

export function unfoldPage() {
  for (const [el, row] of rowFor) {
    delete el.dataset.folded
    row.remove()
  }
  rowFor.clear()
  layoutChanged()
}

/** Where a section is on screen: itself, or the row standing in for it. */
export const anchorFor = (el) => (el?.dataset?.folded ? (rowFor.get(el) ?? el) : el)

/**
 * Opens whatever is hiding `el`. Every jump into the page calls this first:
 * a hidden target has no position to scroll to.
 */
export function openFoldFor(el) {
  if (!el?.closest) return
  const folded = el.closest('[data-folded]')
  if (folded) {
    setOpen(folded, true)
    layoutChanged()
  }
  const self = el.closest('[data-fold-part="self"]')
  self?.querySelector('button[aria-expanded="false"]')?.click()
}
