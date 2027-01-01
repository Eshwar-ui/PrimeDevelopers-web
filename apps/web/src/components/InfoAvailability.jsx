import { Fragment, useId, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { CaretDown, CaretRight, X } from '@phosphor-icons/react'
import CustomSelect from './CustomSelect'
import { CapTag, TenantMark } from './UnitTags'
import { NO_FILTERS, filterAvailability, filterOptions, statusCounts, statusMeta } from '../lib/infoAvailability'
import { PHONE } from '../lib/readingMode'
import { unitTitle } from '../lib/unitPage'

// The body of the info page's Availability band: the property's totals, two
// filters, and every unit or lot under them. `data` is propertyAvailability()'s
// result, which is where the counting is done and explained.
//
// A building is a disclosure rather than a block that is always open. Leander
// has eighty-one units and this band stands in front of the site plan; closed,
// ten buildings are ten lines that already say how much of each is free. One is
// open on arrival so the rows are never a surprise — except on a phone, where one
// building can be twenty rows and pushes the other nine off the screen. Choosing a filter opens
// every building it leaves, because the rows are then what was asked for.

const NOUN = { units: ['unit', 'units'], lots: ['lot', 'lots'] }

/** Land is one long list with no buildings to fold it by, so it shows this many until asked. */
const LOTS_SHOWN = 12

export default function InfoAvailability({ data }) {
  const [filters, setFilters] = useState(NO_FILTERS)
  // Buildings somebody opened or closed by hand, over the rule below. Cleared
  // with every change of filter, which is a new list.
  const [toggled, setToggled] = useState({})
  const [allLots, setAllLots] = useState(false)
  const [phone] = useState(() => window.matchMedia(PHONE).matches)
  const filterRow = useRef(null)

  const { groups, shown } = useMemo(() => filterAvailability(data, filters), [data, filters])
  const options = useMemo(() => filterOptions(data, filters), [data, filters])
  const [one, many] = NOUN[data.kind]
  const noun = (n) => (n === 1 ? one : many)
  const filtered = Boolean(filters.status || filters.group)

  const change = (next) => {
    setFilters(next)
    setToggled({})
    setAllLots(false)
  }

  const first = (groups.find((g) => g.count.available > 0) ?? groups[0])?.key
  const isOpen = (key) => toggled[key] ?? (filtered || (key === first && (!phone || groups.length === 1)))
  const allOpen = groups.every((g) => isOpen(g.key))

  const totals = [{ value: 'total', label: `Total ${many}`, count: data.count.total }, ...statusCounts(data.count)]

  return (
    <div className="mt-4 md:mt-10">
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:flex md:flex-wrap md:gap-3">
        {totals.map((t) => (
          <div
            key={t.value}
            className={`flex flex-col-reverse justify-end rounded-2xl border px-4 py-3 md:min-w-36 md:px-5 md:py-4 ${
              t.value === 'available' && t.count > 0 ? 'border-[var(--color-status-available)] bg-[color-mix(in_srgb,var(--color-status-available)_14%,transparent)]' : 'border-[var(--color-line)] bg-surface'
            }`}
          >
            <dt className="mt-1 font-body text-[13px] font-semibold leading-snug text-content/75 md:mt-1.5 md:text-[14px]">{t.label}</dt>
            <dd className="numeral flex items-center gap-2.5 font-display text-[1.9rem] font-bold leading-none text-content md:[font-size:clamp(2rem,2.6vw,2.6rem)]">
              {/* Beside the number rather than over it: the two are read together. */}
              {t.swatch && <span aria-hidden className={`size-3 shrink-0 rounded-full ${t.swatch}`} />}
              {t.count}
            </dd>
          </div>
        ))}
      </dl>

      <div ref={filterRow} role="group" aria-label={`Filter ${many}`} className="mt-4 flex flex-wrap items-center gap-2 md:mt-10 md:gap-3">
        <Filter
          label="Status"
          any="Any status"
          value={filters.status}
          options={options.status}
          onChange={(status) => change({ ...filters, status })}
        />
        {options.group.length > 1 && (
          <Filter
            label="Building"
            any="All buildings"
            value={filters.group}
            options={options.group}
            onChange={(group) => change({ ...filters, group })}
          />
        )}
        {filtered && (
          <button
            type="button"
            onClick={() => {
              change(NO_FILTERS)
              // This button goes with the filters, so the keyboard goes back to
              // the first of them rather than to the top of the page.
              filterRow.current?.querySelector('button')?.focus({ preventScroll: true })
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 font-body text-[13px] font-bold text-accent transition-colors duration-200 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <X aria-hidden weight="bold" className="size-3.5" />
            Clear filters
          </button>
        )}
      </div>

      <div className="mt-1 flex min-h-11 items-center justify-between gap-4 md:mt-6">
        <p aria-live="polite" className="font-body text-[14px] text-content/70">
          {filtered ? (
            <>
              <span className="font-bold tabular-nums text-content">{shown}</span> of {data.count.total} {noun(data.count.total)}
            </>
          ) : (
            `${data.count.total} ${noun(data.count.total)}${groups.length > 1 ? ` in ${groups.length} buildings` : ''}`
          )}
        </p>
        {groups.length > 1 && (
          <button
            type="button"
            onClick={() => setToggled(Object.fromEntries(groups.map((g) => [g.key, !allOpen])))}
            className="inline-flex min-h-11 items-center rounded-full px-3 font-body text-[13px] font-bold text-accent transition-colors duration-200 hover:text-content focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {allOpen ? 'Close all buildings' : 'Open all buildings'}
          </button>
        )}
      </div>

      {groups.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-[var(--color-line)] bg-surface px-5 py-4 md:py-6 font-body text-[15px] text-content/70">
          No {many} match both filters.
        </p>
      ) : data.kind === 'lots' ? (
        <Lots
          group={groups[0]}
          figures={data.has.figures}
          limit={allLots ? Infinity : LOTS_SHOWN}
          onShowAll={() => setAllLots(true)}
        />
      ) : (
        <ul className="mt-1 flex flex-col gap-2 md:mt-3 md:gap-3">
          {groups.map((g) => (
            <li key={g.key}>
              <Building
                group={g}
                has={data.has}
                noun={noun}
                open={isOpen(g.key)}
                onToggle={() => setToggled((prev) => ({ ...prev, [g.key]: !isOpen(g.key) }))}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** One filter. The number beside an option is what choosing it would show. */
function Filter({ label, any, value, options, onChange }) {
  const chosen = options.find((o) => o.value === value)
  return (
    <div className="min-w-0 max-md:flex-1 max-md:basis-[calc(50%-0.25rem)] md:w-56">
      <CustomSelect
        // The control's name covers its text for a screen reader, so the name carries the choice.
        label={`${label}: ${chosen?.label ?? any}`}
        value={value}
        options={[
          { value: '', label: any },
          ...options.map((o) => ({ value: o.value, label: `${o.label} (${o.count})`, triggerLabel: o.label, disabled: !o.count && o.value !== value })),
        ]}
        onChange={onChange}
      />
    </div>
  )
}

const HEAD = 'px-3 py-1.5 md:py-3 font-body text-[12px] font-bold text-content/70 first:pl-4 last:pr-4 md:px-4 md:first:pl-6 md:last:pr-6'
const CELL = 'px-3 py-1.5 md:py-3 align-top font-body text-[14px] leading-6 tabular-nums text-content/80 last:pr-4 md:px-4 md:text-[15px] md:last:pr-6'
const ROW = 'border-t border-[var(--color-line)]'

/** A missing value: a dash to look at, words to listen to. */
const None = () => (
  <>
    <span aria-hidden>—</span>
    <span className="sr-only">Not listed</span>
  </>
)

/** Status is carried by the word; the dot only repeats it. */
function Status({ value, label }) {
  const meta = statusMeta(value)
  return (
    <span className="flex items-start gap-2">
      <span aria-hidden className={`mt-2 size-2 shrink-0 rounded-full ${meta.swatch}`} />
      {label ?? meta.label}
    </span>
  )
}

const Prices = ({ rows }) =>
  rows.map(([term, value]) => (
    <span key={term} className="block">
      {/* "Price: On request" says "price" twice under a Price heading. */}
      {term !== 'Price' && <span className="text-content/60">{term} </span>}
      {/* Inline-block: a figure that will not fit moves down whole, not split at "/ SF". */}
      <span className="inline-block">{value}</span>
    </span>
  ))

/** One building: its name and how much of it is free, over a table of its units. */
function Building({ group, has, noun, open, onToggle }) {
  const id = useId()
  const { label, count, rows, unlisted } = group
  const parts = statusCounts(count)
  // "20 units, all leased" and "1 unit, sold", rather than the same number twice.
  const whole = parts.length === 1 && parts[0].count === count.total
  const all = count.total > 1 ? 'all ' : ''

  return (
    <div className="rounded-2xl border border-[var(--color-line)] bg-surface">
      <h3>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
          className="group flex min-h-12 w-full items-center gap-4 rounded-2xl px-4 py-2 md:min-h-16 md:py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:px-6"
        >
          <span className="flex min-w-0 flex-1 flex-col gap-x-5 gap-y-0.5 sm:flex-row sm:items-baseline">
            <span className="font-display text-[16px] font-bold text-content md:text-[17px] transition-colors duration-200 group-hover:text-accent sm:w-36 sm:shrink-0">
              {label}
            </span>
            <span className="font-body text-[14px] tabular-nums text-content/70">
              {count.total} {noun(count.total)}
              {parts.map((s) => (
                <Fragment key={s.value}>
                  {', '}
                  {/* What is free is what a visitor runs down this list for. */}
                  <span className={s.value === 'available' ? 'font-bold text-content' : undefined}>
                    {whole ? all : `${s.count} `}
                    {s.label.toLowerCase()}
                  </span>
                </Fragment>
              ))}
            </span>
          </span>
          <CaretDown
            aria-hidden
            weight="bold"
            className={`size-4 shrink-0 text-content/60 transition-transform duration-200 ease-brand ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </h3>

      <div id={id} hidden={!open}>
        {rows.length > 0 && (
          // Fixed columns, so the figures of one building stand under those of
          // the next. A phone keeps three; tenant and price move under the
          // status they explain.
          <table className="w-full table-fixed border-collapse text-left">
            <caption className="sr-only">Units in {label}</caption>
            <thead>
              <tr className={ROW}>
                <th scope="col" className={`${HEAD} w-[31%] md:w-[22%]`}>
                  Unit
                </th>
                <th scope="col" className={`${HEAD} w-[29%] md:w-[18%]`}>
                  Size
                </th>
                <th scope="col" className={HEAD}>
                  Status
                </th>
                {has.tenant && (
                  <th scope="col" className={`${HEAD} hidden md:table-cell md:w-[30%]`}>
                    Tenant
                  </th>
                )}
                {has.price && (
                  <th scope="col" className={`${HEAD} hidden md:table-cell md:w-[30%]`}>
                    Price
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.key} className={ROW}>
                  <th scope="row" className="pl-4 pr-2 md:py-0.5 align-top font-normal md:pl-6">
                    <UnitName row={row} building={label} />
                    {row.count > 1 && (
                      <span className="-mt-1.5 block pb-2 font-body text-[13px] text-content/60">
                        {row.count} {noun(row.count)}
                      </span>
                    )}
                  </th>
                  <td className={CELL}>{row.size ?? <None />}</td>
                  <td className={CELL}>
                    <Status value={row.status} label={row.tag} />
                    {row.cap && <CapTag className="mb-1.5 md:mb-0" />}
                    <span className="block text-[13px] leading-5 text-content/70 md:hidden">
                      {row.tenant && (
                        <span className="block break-words">
                          <span className="sr-only">Tenant: </span>
                          {row.tenant}
                        </span>
                      )}
                      {has.price && <Prices rows={row.prices} />}
                    </span>
                  </td>
                  {has.tenant && <td className={`${CELL} hidden break-words md:table-cell`}>
                    {row.tenant || row.logo ? (
                      <span className="flex items-center gap-3">
                        <TenantMark unit={row} className="h-9 w-[4.5rem] p-1" />
                        {row.tenant}
                      </span>
                    ) : (
                      <None />
                    )}
                  </td>}
                  {has.price && (
                    <td className={`${CELL} hidden md:table-cell`}>{row.prices.length ? <Prices rows={row.prices} /> : <None />}</td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {unlisted > 0 && (
          <p className={`${ROW} px-4 py-4 font-body text-[14px] text-content/70 md:px-6`}>
            {rows.length
              ? `${unlisted} more ${noun(unlisted)} in this building ${unlisted === 1 ? 'is' : 'are'} not listed one by one yet.`
              : `The ${noun(2)} of this building are not listed one by one yet.`}
          </p>
        )}
      </div>
    </div>
  )
}

/** The unit's number, leading to its own page wherever it has one. */
function UnitName({ row, building }) {
  const name = row.label || 'No number'
  const type = 'font-display text-[15px] font-bold tabular-nums'
  if (!row.href) return <span className={`block py-1.5 leading-6 md:py-2.5 ${type} text-content`}>{name}</span>
  return (
    <Link
      to={row.href}
      aria-label={`${unitTitle(row.label)}, ${building}: details`}
      className={`group/unit inline-flex items-start gap-1.5 rounded-md py-1.5 max-md:min-h-11 md:py-2.5 leading-6 ${type} text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}
    >
      <span className="underline-offset-4 group-hover/unit:underline">{name}</span>
      <CaretRight aria-hidden weight="bold" className="mt-1.5 size-3 shrink-0" />
    </Link>
  )
}

/** Land: one table, no buildings to group it by and no page per lot to lead to. */
function Lots({ group, figures, limit, onShowAll }) {
  const rows = group.rows.slice(0, limit)
  const rest = group.rows.length - rows.length
  return (
    <div className="mt-3 max-w-[64rem] rounded-2xl border border-[var(--color-line)] bg-surface">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">Lots, with their size and status</caption>
        <thead>
          <tr>
            <th scope="col" className={`${HEAD} w-[18%]`}>
              Lot
            </th>
            {figures.map((f) => (
              <th key={f.key} scope="col" className={HEAD}>
                {f.label}
              </th>
            ))}
            <th scope="col" className={`${HEAD} w-[34%] md:w-auto`}>
              Status
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className={ROW}>
              <th scope="row" className={`${CELL} pl-4 font-display font-bold text-content md:pl-6`}>
                {row.label}
              </th>
              {figures.map((f) => (
                <td key={f.key} className={CELL}>
                  {row.figures[f.key] ?? <None />}
                </td>
              ))}
              <td className={CELL}>
                <Status value={row.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rest > 0 && (
        <div className={`${ROW} p-2`}>
          <button
            type="button"
            onClick={onShowAll}
            className="min-h-11 w-full rounded-xl font-body text-[14px] font-bold text-accent transition-colors duration-200 hover:bg-content/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            Show all {group.rows.length} lots
          </button>
        </div>
      )}
    </div>
  )
}
