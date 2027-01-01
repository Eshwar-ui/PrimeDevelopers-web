import { layoutChanged } from '../lib/layoutChanged'
import { useRemembered } from './useRemembered'

/**
 * Shows the first `limit` items of a long list on a phone, with a button for
 * the rest. `md` and wider always gets the whole list.
 *
 * Done with a class on each item rather than by slicing the array: every item
 * stays in the document at every width, for search engines and for anyone who
 * rotates the phone.
 *
 *   const list = usePhoneLimit(items.length, 4, 'deals')
 *   items.map((item, i) => <li className={list.item(i)}>…)
 *   {list.button}
 */
export function usePhoneLimit(total, limit, noun = '') {
  const [open, setOpen] = useRemembered(`open:${noun}:${limit}`, false)
  // One leftover is shown rather than hidden: the button would be as tall.
  const long = total > limit + 1
  const toggle = () => {
    setOpen((v) => !v)
    layoutChanged()
  }

  return {
    item: (index) => (long && !open && index >= limit ? 'max-md:hidden' : ''),
    button: long ? (
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-content/20 px-5 font-body text-[14px] font-bold text-content transition-colors duration-200 hover:border-accent hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:hidden"
      >
        {open ? 'Show fewer' : `Show all ${total}${noun ? ` ${noun}` : ''}`}
      </button>
    ) : null,
  }
}
