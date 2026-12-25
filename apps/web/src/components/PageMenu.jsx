import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation } from 'react-router-dom'
import { ArrowUp, ListBullets, X } from '@phosphor-icons/react'
import { lenis } from '../hooks/useSmoothScroll'
import { useScrollLock } from '../hooks/useScrollLock'
import { hashId } from '../lib/hashId'
import { scrollToElement } from '../lib/scrollToElement'
import {
  PHONE,
  anchorFor,
  foldPage,
  openFoldFor,
  pageSections,
  savedReadingMode,
  saveReadingMode,
  unfoldPage,
} from '../lib/readingMode'

/** Clear of the header, and of the property pages' tabs where they are pinned under it. */
const topOffset = () => (document.querySelector('[data-section-tabs]') ? -144 : -84)

/**
 * Moves the keyboard and screen reader to where the page has just gone. The
 * sheet takes the focused button with it as it closes, and without this the
 * next Tab starts again from the top of the document.
 */
const focusOn = (el) => {
  if (!el) return
  if (el.tabIndex < 0) {
    el.setAttribute('tabindex', '-1')
    // A place to continue from, not a control, so no ring round a whole section.
    el.style.outline = 'none'
  }
  el.focus({ preventScroll: true })
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'

/**
 * The phone's way round a long page: a button that opens the list of its
 * sections, the reading-mode switch and the way back to the top.
 *
 * Mounted once beside the navbar. Hidden from `md` up, where the pages are not
 * long and none of this runs.
 */
export default function PageMenu() {
  const { pathname, hash } = useLocation()
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE).matches)
  const [reading, setReading] = useState(savedReadingMode)
  const [scrolled, setScrolled] = useState(false)
  const [sections, setSections] = useState(null)
  const trigger = useRef(null)
  // The last jump goes on correcting itself for a few seconds. The next one ends it.
  const cancelScroll = useRef(null)
  const scrollTo = (el) => {
    cancelScroll.current?.()
    cancelScroll.current = el && scrollToElement(el, { offset: topOffset() })
  }

  useEffect(() => () => cancelScroll.current?.(), [pathname])

  useEffect(() => {
    const query = window.matchMedia(PHONE)
    const onChange = () => setPhone(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  // Out of the way until there is something to come back up from.
  useEffect(() => {
    if (!phone) return undefined
    const onScroll = () => setScrolled(window.scrollY > window.innerHeight * 0.6)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [phone])

  // Layout effect and a mutation observer, both of which run before the
  // browser paints: a section is never seen open and then snapping shut.
  useLayoutEffect(() => {
    const root = document.querySelector('main')
    if (!root || !phone || !reading) return undefined
    foldPage()
    const observer = new MutationObserver(foldPage)
    observer.observe(root, { childList: true, subtree: true })
    return () => {
      observer.disconnect()
      unfoldPage()
    }
  }, [phone, reading])

  // A link into the page opens its target before anything measures where it
  // is. In the capture phase, so this comes ahead of the link's own handler.
  useEffect(() => {
    const onClick = (event) => {
      const link = event.target.closest?.('a[href^="#"]')
      const id = link && hashId(link.getAttribute('href'))
      if (id) openFoldFor(document.getElementById(id))
    }
    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [])

  useLayoutEffect(() => {
    const id = hashId(hash)
    if (id) openFoldFor(document.getElementById(id))
  }, [hash, pathname])

  // Another page closes the sheet: its list is of the one just left.
  const [shownFor, setShownFor] = useState(pathname)
  if (shownFor !== pathname) {
    setShownFor(pathname)
    setSections(null)
  }

  if (!phone) return null

  const close = () => {
    setSections(null)
    trigger.current?.focus({ preventScroll: true })
  }

  const jump = (el) => {
    setSections(null)
    openFoldFor(el)
    focusOn(el)
    scrollTo(el)
  }

  const toTop = () => {
    setSections(null)
    // The button this was opened from is hidden up there.
    focusOn(document.querySelector('main'))
    scrollTo(null)
    // After the sheet lets go of the scroll lock.
    requestAnimationFrame(() => requestAnimationFrame(() => (lenis.current ? lenis.current.scrollTo(0) : window.scrollTo(0, 0))))
  }

  // Turning it on or off changes the page's length several times over. The
  // section being read stays where it was, whichever way it went.
  const toggleReading = () => {
    const line = window.innerHeight * 0.4
    const current = pageSections().findLast(({ el }) => anchorFor(el).getBoundingClientRect().top <= line)?.el
    saveReadingMode(!reading)
    setReading(!reading)
    close()
    if (!current) return
    requestAnimationFrame(() => {
      const anchor = anchorFor(current)
      focusOn(anchor)
      scrollTo(anchor)
    })
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        onClick={() => setSections(pageSections())}
        aria-haspopup="dialog"
        aria-expanded={Boolean(sections)}
        className={`fixed bottom-[max(1rem,env(safe-area-inset-bottom))] right-4 z-30 inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface/95 pl-3.5 pr-4 font-body text-[13px] font-bold text-content shadow-[0_10px_30px_-12px_rgba(0,0,0,0.55)] backdrop-blur-md transition-[opacity,translate,visibility] duration-300 md:hidden ${FOCUS} ${
          scrolled ? '' : 'invisible translate-y-3 opacity-0'
        }`}
      >
        <ListBullets aria-hidden weight="bold" className="size-4 text-accent" />
        On this page
      </button>
      {sections &&
        createPortal(
          <Sheet sections={sections} reading={reading} onReading={toggleReading} onJump={jump} onTop={toTop} onClose={close} />,
          document.body,
        )}
    </>
  )
}

function Sheet({ sections, reading, onReading, onJump, onTop, onClose }) {
  const dialog = useRef(null)
  useScrollLock()

  useEffect(() => {
    dialog.current?.focus()
  }, [])

  const onKeyDown = (event) => {
    if (event.key === 'Escape') return onClose()
    if (event.key !== 'Tab') return undefined
    const stops = dialog.current.querySelectorAll('button')
    const edge = event.shiftKey ? stops[0] : stops[stops.length - 1]
    if (document.activeElement !== edge && document.activeElement !== dialog.current) return undefined
    event.preventDefault()
    stops[event.shiftKey ? stops.length - 1 : 0].focus()
    return undefined
  }

  return (
    <div className="page-menu-scrim fixed inset-0 z-[100] flex items-end bg-charcoal/55 md:hidden" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="page-menu-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="page-menu-sheet flex max-h-[82svh] w-full flex-col rounded-t-3xl border-t border-line bg-surface text-content outline-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-4 pl-5 pr-3 pt-3">
          <h2 id="page-menu-title" className="font-display text-[17px] font-bold">
            On this page
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className={`grid size-11 place-items-center rounded-full text-content/70 ${FOCUS}`}>
            <X aria-hidden weight="bold" className="size-4" />
          </button>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={reading}
          onClick={onReading}
          className={`mx-5 mt-1 flex min-h-14 shrink-0 items-center justify-between gap-4 rounded-2xl bg-surface-alt px-4 py-2.5 text-left ${FOCUS}`}
        >
          <span className="min-w-0">
            <span className="block font-body text-[15px] font-bold">Reading mode</span>
            <span className="block font-body text-[13px] leading-snug text-content/65">Show headings only. Tap one to open it.</span>
          </span>
          <span aria-hidden className={`relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ${reading ? 'bg-accent' : 'bg-content/25'}`}>
            <span className={`absolute top-0.5 size-5 rounded-full bg-white shadow-sm transition-[left] duration-200 ${reading ? 'left-[1.375rem]' : 'left-0.5'}`} />
          </span>
        </button>

        {sections.length > 0 && (
          <ul data-lenis-prevent className="mt-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5">
            {sections.map(({ el, title }, i) => (
              <li key={i} className="border-b border-line last:border-b-0">
                <button type="button" onClick={() => onJump(el)} className={`flex min-h-12 w-full items-center py-2 text-left font-body text-[15px] leading-snug text-content/85 ${FOCUS}`}>
                  <span className="line-clamp-2">{title}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="shrink-0 border-t border-line px-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <button
            type="button"
            onClick={onTop}
            className={`flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-content/20 font-body text-[14px] font-bold ${FOCUS}`}
          >
            <ArrowUp aria-hidden weight="bold" className="size-4" />
            Back to top
          </button>
        </div>
      </div>
    </div>
  )
}
