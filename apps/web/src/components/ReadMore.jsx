import { useLayoutEffect, useRef, useState } from 'react'
import { layoutChanged } from '../lib/layoutChanged'

/**
 * Long copy, held to a few lines on a phone behind "Read more". From `md` up it
 * is the plain block it wraps: no clip, no button.
 *
 * The text is clipped, never removed, so search engines and screen readers
 * still get all of it. The button only appears when something is actually cut
 * off, measured rather than guessed from the length of the copy — the same
 * paragraph is four lines on one phone and six on another. `dark` is for copy
 * on one of the grounds that stay dark in both themes.
 */
export default function ReadMore({ children, lines = 5, dark = false, className = '' }) {
  const box = useRef(null)
  const [open, setOpen] = useState(false)
  const [cut, setCut] = useState(false)

  // Layout effect, so long copy is already cut on the first frame it is seen.
  useLayoutEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver === 'undefined') return undefined
    // Against the limit, not the box: `scrollHeight` is the whole text whether
    // or not it is clipped. Two lines of slack, because hiding the last line or
    // two behind a button costs more height than it saves.
    const check = () => {
      const line = parseFloat(getComputedStyle(el).lineHeight) || 26
      setCut(el.scrollHeight > line * (lines + 2) + 2)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [lines, children])

  const toggle = () => {
    setOpen((v) => !v)
    layoutChanged()
  }

  return (
    <div className={className}>
      <div
        ref={box}
        // `lh` is one line of whatever type the caller set, so the cut always
        // falls between lines.
        style={{ '--read-lines': lines }}
        // A link further down the text can still be reached with the keyboard;
        // reaching it opens the block, so focus never lands on something hidden.
        onFocusCapture={() => !open && cut && toggle()}
        className={
          cut && !open
            ? 'max-md:max-h-[calc(var(--read-lines)*1lh)] max-md:overflow-hidden max-md:[mask-image:linear-gradient(#000_55%,transparent)]'
            : undefined
        }
      >
        {children}
      </div>
      {cut && (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          className={`inline-flex min-h-11 items-center gap-1.5 font-body text-[14px] font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:hidden ${dark ? 'text-accent-soft' : 'text-accent'}`}
        >
          {open ? 'Show less' : 'Read more'}
          <svg aria-hidden viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`size-3.5 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}>
            <path d="m3.5 6 4.5 4.5L12.5 6" />
          </svg>
        </button>
      )}
    </div>
  )
}
