import { Suspense, lazy, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import ErrorBoundary from './ErrorBoundary'
import ViewerFallback from './floorplan/ViewerFallback'
import ViewerLaunch from './floorplan/ViewerLaunch'
import { loadViewer, useViewerState } from './floorplan/useViewerState'
import { lotEntries } from '../lib/siteModel'
import { UNIT_STATUSES, unitStatusMeta } from '../lib/unitStatus'

// The 3D site plan above a land page's lot cards (Rio Ranch).
//
// The same viewer the plazas use, with one entry per lot instead of one per
// unit: each lot carries its letter and its status colour, and a tap opens it in
// the panel beside the plan. Selection is the lot's letter, held by PropertyLots,
// so the cards below and the model drive the same thing.

const HEIGHT = 'h-[360px] sm:h-[460px] md:h-[540px] lg:h-[620px]'

// For a model whose lots nobody has tagged yet. ModelViewer would draw one of
// those grey throughout, so it keeps the plain orbit view with the file's own
// colours.
const PlainCanvas = lazy(() => import('./floorplan/LotsModelCanvas'))

export default function LotsSiteModel({ property, siteModel, rows, fields, selected, onSelect }) {
  const entries = useMemo(() => lotEntries(siteModel, rows), [siteModel, rows])
  const lots = useMemo(() => entries.filter((entry) => entry.kind === 'unit'), [entries])
  const homeIndexes = useMemo(() => [...new Set(lots.map((entry) => entry.index))], [lots])
  const current = selected ? lots.find((entry) => entry.lot.lot === selected) : null
  const selection = useMemo(() => (current ? [current.index] : []), [current])

  const viewer = useViewerState(siteModel?.url ?? null)
  const [mode, setMode] = useState('3d')
  const launch = (next) => () => {
    setMode(next)
    viewer.activate()
  }
  if (!siteModel?.url) return null

  const { Viewer } = viewer
  const loading = (
    <div className={`flex items-center justify-center rounded-2xl border border-line bg-surface-alt ${HEIGHT}`}>
      <span className="eyebrow text-content/70">Loading site plan…</span>
    </div>
  )

  let plan
  if (viewer.failure) {
    plan = (
      <ViewerFallback
        reason={viewer.failure.reason}
        hint="Every lot is listed below."
        poster={siteModel.poster}
        height={HEIGHT}
        onRetry={viewer.retry}
      />
    )
  } else if (!viewer.activated) {
    plan = (
      <ViewerLaunch
        poster={siteModel.poster}
        height={HEIGHT}
        onLaunch={launch('3d')}
        onLaunch2D={lots.length ? launch('2d') : undefined}
        onPrefetch={loadViewer}
      />
    )
  } else {
    plan = (
      <ErrorBoundary key={viewer.attempt} onError={(error) => viewer.fail(error, 'chunk')}>
        <Suspense fallback={loading}>
          {lots.length ? (
            <Viewer
              url={siteModel.url}
              siteEntries={entries}
              selection={selection}
              onSelect={(index) => {
                const lot = lots.find((entry) => entry.index === index)
                if (lot) onSelect(lot.lot.lot)
              }}
              homeIndexes={homeIndexes}
              labelKinds={LABELS}
              groundless
              noun="lot"
              orientation={Number.isFinite(siteModel.orientation) ? siteModel.orientation : null}
              onError={viewer.fail}
              poster={siteModel.poster}
              fileSize={siteModel.fileSize}
              defaultMode={mode}
              height={HEIGHT}
            />
          ) : (
            <PlainCanvas url={siteModel.url} height={HEIGHT} />
          )}
        </Suspense>
      </ErrorBoundary>
    )
  }

  if (!lots.length) return <div className="mt-5 md:mt-10">{plan}</div>

  return (
    <div className="mt-5 grid gap-3 md:mt-10 md:gap-4 lg:grid-cols-[minmax(0,2.4fr)_minmax(18rem,1fr)] lg:items-stretch">
      <div className="min-w-0">{plan}</div>
      <LotPanel property={property} rows={rows} fields={fields} lot={current?.lot ?? null} onClear={() => onSelect(null)} />
    </div>
  )
}

// Outside the component: a new array each render would rebuild every label.
const LABELS = ['unit', 'road']

/** The open lot, or how many of each status there are while none is open. */
function LotPanel({ property, rows, fields, lot, onClear }) {
  const status = lot ? unitStatusMeta(lot.status) : null
  const counts = UNIT_STATUSES.map((s) => ({
    ...s,
    count: rows.filter((row) => (row.status || 'available') === s.value).length,
  })).filter((s) => s.count > 0)
  const available = counts.find((s) => s.value === 'available')?.count ?? 0

  return (
    <aside aria-live="polite" className="flex flex-col gap-3 rounded-2xl border border-line bg-surface px-4 py-4 md:gap-5 md:px-6 md:py-6">
      {lot ? (
        <>
          <div className="flex items-start justify-between gap-4">
            <h3 className="font-display text-[1.5rem] font-bold leading-none md:text-[2rem] tracking-[-0.02em] text-content">
              Lot {String(lot.lot).replace(/^lot\s+/i, '')}
            </h3>
            <span className={`rounded-full px-3 py-1 font-body text-[11px] font-bold uppercase tracking-[0.12em] ${status.pill}`}>
              {status.label}
            </span>
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-line pt-3 md:gap-y-4 md:pt-5">
            {fields
              .filter(([key]) => Number.isFinite(lot[key]))
              .map(([key, label, format]) => (
                <div key={key} className="min-w-0">
                  <dt className="font-body text-[11px] font-bold uppercase tracking-[0.14em] text-content/60">{label}</dt>
                  <dd className="mt-1 font-display text-[1.25rem] font-bold tabular-nums text-content">{format(lot[key])}</dd>
                </div>
              ))}
          </dl>
          {lot.note && <p className="font-body text-[15px] leading-relaxed text-content/70">{lot.note}</p>}
          <div className="mt-auto flex flex-wrap items-center gap-x-6 gap-y-3 pt-2">
            {(lot.status || 'available') === 'available' && (
              <Link
                to={`/contact?${new URLSearchParams({
                  property: property.id,
                  unit: lot.lot,
                  status: 'available',
                  from: `/properties/${property.slug}`,
                })}`}
                className="inline-flex min-h-11 items-center rounded-full bg-accent px-6 font-body text-[14px] font-bold text-white transition-colors duration-200 hover:bg-prime-deep focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:text-void"
              >
                Enquire about this lot
              </Link>
            )}
            <button
              type="button"
              onClick={onClear}
              className="inline-flex min-h-11 items-center font-body text-[14px] font-bold text-content/70 underline underline-offset-4 transition-colors duration-200 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Show all lots
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="font-display text-lg font-medium leading-snug md:text-2xl text-content/85">
            <span className="text-accent">{available}</span> of {rows.length} lots available
          </p>
          <ul className="flex flex-wrap gap-x-5 gap-y-1 border-line md:flex-col md:flex-nowrap md:gap-0 md:divide-y md:divide-line md:border-y">
            {counts.map((s) => (
              <li key={s.value} className="flex items-center justify-between gap-2 md:gap-3 md:py-2.5">
                <span className="inline-flex items-center gap-2.5 font-body text-[14px] font-semibold text-content/80">
                  <span aria-hidden className={`size-2 rounded-full ${s.swatch}`} />
                  {s.label}
                </span>
                <span className="font-display text-[15px] font-bold tabular-nums text-content">{s.count}</span>
              </li>
            ))}
          </ul>
          <p className="mt-auto font-body text-sm leading-relaxed text-content/70">
            Select a lot on the plan, or from the list below, to see its size and whether it is available.
          </p>
        </>
      )}
    </aside>
  )
}
