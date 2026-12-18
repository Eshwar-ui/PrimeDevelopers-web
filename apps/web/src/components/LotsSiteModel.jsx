import { Suspense, lazy, useState } from 'react'
import { Cube } from '@phosphor-icons/react'
import ActionButton from './ActionButton'
import ErrorBoundary from './ErrorBoundary'

// The 3D site plan above a land page's lot cards (Rio Ranch). Waits for a
// press before it loads three and the model, for the same reasons as
// ViewerLaunch: the chunk is large and a live canvas takes the drag a phone
// needs to scroll with.

const loadCanvas = () => import('./floorplan/LotsModelCanvas')
const LotsModelCanvas = lazy(loadCanvas)

const HEIGHT = 'h-[380px] sm:h-[440px] md:h-[520px]'

// The colours scripts/prepare-lot-model.mjs gives each layer. A model can
// carry its own lot colour (`siteModel.lotColor`) — the commercial page's is blue.
const LEGEND = [
  ['Lots', '#f6c47c'],
  ['Roads', '#5f636b'],
  ['Green space', '#b9d29f'],
  ['Water', '#8fc1e3'],
]

export default function LotsSiteModel({ siteModel }) {
  const [open, setOpen] = useState(false)
  if (!siteModel?.url) return null
  const legend = LEGEND.map(([label, hex]) => [label, label === 'Lots' ? siteModel.lotColor || hex : hex])

  return (
    <figure className="mt-10">
      {open ? (
        <ErrorBoundary
          name="lots-site-model"
          fallback={
            <div className={`flex items-center justify-center rounded-2xl border border-line bg-surface-alt ${HEIGHT}`}>
              <span className="eyebrow text-content/70">The 3D site plan could not be shown on this device.</span>
            </div>
          }
        >
          <Suspense
            fallback={
              <div className={`flex items-center justify-center rounded-2xl border border-line bg-surface-alt ${HEIGHT}`}>
                <span className="eyebrow text-content/70">Loading site plan…</span>
              </div>
            }
          >
            <LotsModelCanvas url={siteModel.url} height={HEIGHT} />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <div
          className={`relative flex flex-col items-center justify-center gap-3 overflow-hidden rounded-2xl border border-line bg-surface-alt ${HEIGHT}`}
        >
          {siteModel.poster && (
            <img src={siteModel.poster} alt="" className="absolute inset-0 h-full w-full object-contain opacity-30" />
          )}
          <ActionButton as="button" type="button" onClick={() => setOpen(true)} onMouseEnter={loadCanvas} onFocus={loadCanvas} className="relative">
            <Cube size={18} weight="bold" aria-hidden="true" />
            View 3D site plan
          </ActionButton>
          <span className="relative font-body text-[13px] text-content/70">Rotate and zoom the whole site</span>
        </div>
      )}
      <figcaption className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 font-body text-[13px] text-content/70">
        {legend.map(([label, hex]) => (
          <span key={label} className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="inline-block h-3 w-3 rounded-sm" style={{ background: hex }} />
            {label}
          </span>
        ))}
        {open && <span className="ml-auto">Drag to rotate · scroll or pinch to zoom</span>}
      </figcaption>
    </figure>
  )
}
