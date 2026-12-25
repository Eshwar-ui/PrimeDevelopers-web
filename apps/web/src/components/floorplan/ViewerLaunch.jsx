import { Cube, SquaresFour } from '@phosphor-icons/react'
import ActionButton from '../ActionButton'
import { sized, srcSetFor } from '../../lib/images'

// Equal halves of the card on a phone; from `md` each hugs its label.
const LAUNCH =
  'whitespace-nowrap max-md:flex-1 max-md:px-2 max-[359px]:gap-1.5 max-[359px]:text-[12px] md:max-w-max'

/**
 * What a 3D section shows until the visitor asks for the model.
 *
 * The canvas is not mounted with the page. three/fiber/drei is ~620KB gzipped
 * in its own lazy chunk, a model file can be several megabytes on top of
 * that, and a live canvas on a phone takes the drag the page needs to scroll
 * with. So the section waits for a press — the client asked for exactly that
 * — and only then pays for any of it.
 *
 * Drawn at the viewer's own height, so the press swaps one box for another
 * and the page does not move under the visitor's hand.
 *
 * `onPrefetch` starts the chunk on hover or focus, which is usually a few
 * hundred milliseconds before the click — enough that most of it is already
 * in by the time the skeleton would have shown.
 */
export default function ViewerLaunch({ poster, height, onLaunch, onLaunch2D, onPrefetch }) {
  return (
    <div
      className={`relative isolate overflow-hidden rounded-2xl border border-line bg-surface-alt ${height}`}
    >
      {/* Resized: the poster was the 965 KB original. The card ladder tops out
          at 1200px, which is the widest this column renders on a 2x laptop;
          the resizer serves WebP to match.

          Contained, not covered. The column is half the row and taller than it
          is wide, so `object-cover` cut a landscape photograph down to its
          middle third. The whole picture now shows, over a blurred copy of
          itself so the spare space reads as part of the image rather than as
          empty bars. Both use the same URL, so it downloads once. */}
      {poster && (
        <>
          <img
            src={sized(poster, 'card')}
            srcSet={srcSetFor(poster, 'card')}
            sizes="(min-width: 1024px) 50vw, 100vw"
            alt=""
            aria-hidden
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full scale-110 object-cover opacity-45 blur-2xl"
          />
          <img
            src={sized(poster, 'card')}
            srcSet={srcSetFor(poster, 'card')}
            sizes="(min-width: 1024px) 50vw, 100vw"
            alt=""
            loading="lazy"
            decoding="async"
            // Stops above the buttons on a phone, so nothing covers the model.
            className="absolute inset-x-0 top-0 h-[calc(100%-4.25rem)] w-full object-contain md:h-full"
          />
        </>
      )}
      {/* On a phone the buttons sit side by side along the bottom, clear of the
          picture. From `md` they are over its middle, on a light scrim so they
          read against whatever the picture happens to be. Theme-keyed. */}
      <div className="absolute inset-0 flex flex-col items-center justify-end gap-3 p-3 text-center md:justify-center md:bg-surface-alt/20 md:p-6">
        {/* Two doors into the same viewer: 3D to orbit the model, 2D for the
            flat plan. The second is shown only where the caller can open it. */}
        <div className="flex w-full items-center justify-center gap-2 md:w-auto md:gap-3">
          <ActionButton
            as="button"
            type="button"
            onClick={onLaunch}
            onPointerEnter={onPrefetch}
            onFocus={onPrefetch}
            className={LAUNCH}
          >
            <Cube aria-hidden weight="bold" className="size-4 shrink-0" />
            View 3D model
          </ActionButton>
          {onLaunch2D && (
            <ActionButton
              as="button"
              type="button"
              onClick={onLaunch2D}
              onPointerEnter={onPrefetch}
              onFocus={onPrefetch}
              className={LAUNCH}
            >
              <SquaresFour aria-hidden weight="bold" className="size-4 shrink-0" />
              View 2D plan
            </ActionButton>
          )}
        </div>
        <p className="hidden rounded-full bg-surface-alt/75 px-3 py-1 font-body text-[12px] text-content/80 backdrop-blur-sm md:block">
          {onLaunch2D ? 'Rotate in 3D, or open the flat plan' : 'Rotate, zoom and select a unit'}
        </p>
      </div>
    </div>
  )
}
