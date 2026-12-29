import { useEffect, useMemo, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { motion } from 'motion/react'
import { ArrowSquareOut } from '@phosphor-icons/react'
import { useProperties, useProperty, usePropertiesLoaded, useSection } from '../context/ContentContext'
import ReadMore from '../components/ReadMore'
import { usePhoneLimit } from '../hooks/usePhoneLimit'
import { useSectionNav } from '../hooks/useSectionNav'
import { lenis } from '../hooks/useSmoothScroll'
import { capStatus } from '../lib/capListings'
import { inViewOnce, rise, stagger } from '../lib/motion'
import { phaseTrail } from '../lib/phases'
import { hasSiteModel } from '../lib/siteModel'
import { STATUS_COPY, TAKEN, TENANTED } from '../lib/unitStatus'
import { TenantMark, UnitTag } from '../components/UnitTags'
import { findUnitBySlugs, formatArea, getUnitImages, getUnits, unitPath } from '../lib/units'
import { otherAvailable, unitFactGroups, unitHeadline, unitInvestment, unitPlanKind, unitTitle } from '../lib/unitPage'
import DataPending from '../components/DataPending'
import FloorPlanSection from '../components/FloorPlanSection'
import HighlightCards from '../components/HighlightCards'
import PrimePill from '../components/PrimePill'
import PropertyDetailNav from '../components/PropertyDetailNav'
import Prose from '../components/Prose'
import ResourceSection from '../components/ResourceSection'
import SectionTag from '../components/SectionTag'
import SiteModelSection from '../components/SiteModelSection'
import UnitCard from '../components/UnitCard'
import UnitHero, { HeroAction } from '../components/UnitHero'
import { TenantBlock } from '../components/UnitDetailCard'
import { useCapListings } from '../components/CapListings'

// The section menu. As on the property page, only the bands that render get a
// tab, so a unit with no plan or no neighbours to offer simply has fewer.
const SECTIONS = [
  { id: 'overview', label: 'Overview' },
  { id: 'floor-plans', label: 'Building' },
  { id: 'nearby', label: 'Available units' },
  { id: 'spaces', label: 'Highlights' },
  { id: 'location', label: 'Location' },
  { id: 'resources', label: 'Resources' },
]

const NEARBY_LIMIT = 4

const H2 = 'text-balance font-display font-bold leading-[1.08] tracking-[-0.02em] text-[1.6rem] text-content md:[font-size:clamp(1.9rem,3.4vw,3rem)]'
const TEXT_LINK =
  'inline-flex min-h-11 items-center gap-2 font-body text-[14px] font-semibold text-accent underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent'

/**
 * One unit, on its own page, laid out like the property page it belongs to:
 * hero, section menu, overview, the building with this unit marked, what else
 * is free, then the property's highlights, location and downloads.
 *
 * Most unit records hold little more than a number, a status and a size, so
 * the facts are gathered from the unit, its building and the property's price
 * list (lib/unitPage.js), and anything not on record is left out rather than
 * shown blank.
 *
 * Addressed by building and unit label (`/units/building-7/701`), never by
 * index, for the reason `?building=` gives on the property page: indexes move
 * when the admin reorders, and these are links people send.
 */
export default function UnitPage() {
  const { slug, building: buildingParam, unit: unitParam } = useParams()
  const property = useProperty(slug)
  const properties = useProperties()
  const loaded = usePropertiesLoaded()
  const t = useSection('property_detail_page')
  const go = useSectionNav()
  const found = useMemo(() => findUnitBySlugs(property, buildingParam, unitParam), [property, buildingParam, unitParam])
  const capListings = useCapListings()

  const unit = found?.unit
  const building = found?.building
  const title = unitTitle(unit?.label)

  useEffect(() => {
    if (!unit) return
    const previous = document.title
    document.title = `${title} — ${building.building} · ${property.name}`
    return () => {
      document.title = previous
    }
  }, [unit, title, building, property])

  // A unit that was renamed or removed sends the visitor to its property
  // rather than to a 404 — the link was to a space at that address.
  // Nothing to decide until the property list is in — see propertiesLoaded.
  if (!loaded) return <DataPending of="properties" />
  if (!property) return <Navigate to="/properties" replace />
  if (!found) return <Navigate to={`/properties/${slug}`} replace />

  const d = property.detail ?? {}
  const name = String(property.name ?? '').trim()
  const propertyHref = `/properties/${property.slug}`
  const trail = phaseTrail(properties, property)
  const crumbs = [
    ['Home', '/'],
    ['Properties', '/properties'],
    ...(trail ? [[trail.parent.name, `/properties/${trail.parent.slug}`]] : []),
    [trail?.label ?? name, propertyHref],
  ]

  const isTenanted = TENANTED.has(unit.status)
  const tenant = String(unit.tenant ?? '').trim()
  const offer = isTenanted ? '' : String(d.offer ?? '').trim()
  const investment = unitInvestment(property, building, unit)
  const status = investment ? 'Leased, and for sale with the tenant in place.' : (STATUS_COPY[unit.status] ?? STATUS_COPY.available)
  const summary = unit.description || status
  const nearby = otherAvailable(property, building, unit).slice(0, NEARBY_LIMIT)
  const capDeal = capListings.find(
    (l) => l.propertySlug === property.slug && String(l.unitLabel ?? '').trim().toLowerCase() === String(unit.label ?? '').trim().toLowerCase(),
  )

  // A let unit has nothing to enquire about unless it is being sold with its
  // lease, and that deal is still open. A sold one never has: the page would say
  // "This unit has been sold" beside a button to ask about it.
  const deal = capDeal && capStatus(capDeal.status)
  const canEnquire = !TAKEN.has(unit.status) || (unit.status === 'leased' && (deal ? deal.value === 'listed' : Boolean(investment)))

  const planHref = `${propertyHref}?${new URLSearchParams({ building: building.building ?? '', unit: unit.label ?? '' })}`
  const enquireHref = `/contact?${new URLSearchParams({
    unit: unit.label ?? '',
    building: building.building ?? '',
    status: unit.status ?? '',
    property: property.id ?? '',
    from: unitPath(property.slug, building.building, unit.label),
  })}`
  const enquire = (event) => {
    event.preventDefault()
    go(enquireHref)
  }
  const toNearby = (event) => {
    const section = document.getElementById('nearby')
    if (!section) return
    event.preventDefault()
    if (lenis.current) lenis.current.scrollTo(section, { offset: -120 })
    else section.scrollIntoView({ block: 'start' })
  }

  return (
    <div>
      <UnitHero
        property={property}
        building={building}
        unit={unit}
        title={title}
        images={getUnitImages(unit)}
        figures={unitHeadline(property, building, unit)}
        crumbs={crumbs}
        summary={summary}
      >
        {canEnquire && (
          <HeroAction href={enquireHref} onClick={enquire}>
            Enquire about this unit
          </HeroAction>
        )}
        {!canEnquire && nearby.length > 0 && (
          <HeroAction href="#nearby" onClick={toNearby}>
            See available units
          </HeroAction>
        )}
        <Link
          to={planHref}
          className="inline-flex min-h-11 items-center font-body text-[13px] font-bold uppercase tracking-[0.12em] text-white/75 underline decoration-white/30 underline-offset-8 transition hover:text-white hover:decoration-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
        >
          {building.model?.url || hasSiteModel(property) ? 'See it in 3D' : building.planImage ? 'See it on the plan' : 'See all units'}
        </Link>
      </UnitHero>

      {/* Keyed to the unit: the menu reads which bands are on the page when it
          mounts, and the next unit can have different ones. */}
      <PropertyDetailNav key={`${building.building}/${unit.label}`} property={property} sections={SECTIONS} label="Unit details" />

      {/* ── Overview ─────────────────────────────────────────── */}
      <section id="overview" data-band="light" className="scroll-mt-24 bg-base px-gutter py-section md:py-24">
        <motion.div
          variants={stagger}
          initial="hidden"
          whileInView="show"
          viewport={{ once: true }}
          className="mx-auto max-w-[1560px] rounded-panel bg-surface-alt px-4 py-5 sm:px-10 md:px-12 md:py-14"
        >
          <div className="grid gap-x-16 gap-y-5 md:gap-y-12 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.35fr)] lg:items-start">
            <motion.div variants={rise} className="min-w-0">
              <SectionTag>Overview</SectionTag>
              <h2 className={`mt-2 md:mt-4 max-w-[16ch] max-md:max-w-none ${H2}`}>{title} <span className="whitespace-nowrap">at a glance</span></h2>
              <p className="mt-2.5 max-w-[52ch] font-body text-[15px] leading-[1.55] md:mt-6 md:text-[17px] md:leading-[1.75] text-content/70">
                {building.building} at{' '}
                <Link to={propertyHref} className="text-accent underline decoration-accent/40 underline-offset-4 hover:decoration-accent">
                  {name}
                </Link>
                {property.address ? `, ${property.address}` : ''}
              </p>

              {tenant && (
                <div className="mt-2 max-w-md [&>*]:bg-surface">
                  <TenantBlock name={tenant} logo={unit.logo} logoDark={unit.logoDark} url={unit.tenantUrl} category={unit.tenantCategory} status={unit.status} />
                </div>
              )}

              {offer && (
                <div className="mt-3 max-w-md rounded-2xl md:mt-7 border border-accent/35 bg-accent/[0.06] px-5 py-4">
                  <p className="font-body text-[11px] font-bold uppercase tracking-[0.15em] text-accent">Current offer</p>
                  <p className="mt-1.5 whitespace-pre-line font-body text-[15px] leading-relaxed text-content/80">{offer}</p>
                </div>
              )}

              {capDeal && (
                <Link
                  to={`/cap-properties/${capDeal.slug}`}
                  className="mt-3 flex max-w-md items-center md:mt-7 justify-between gap-4 rounded-2xl border border-ember/50 bg-ember/10 px-5 py-4 font-body text-[15px] text-content transition-colors hover:border-ember focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span>
                    <span className="block text-[11px] font-bold uppercase tracking-[0.16em] text-content/70">
                      CAP / NNN investment · {deal.label}
                    </span>
                    See this unit&rsquo;s lease and return
                  </span>
                  <span aria-hidden>→</span>
                </Link>
              )}
            </motion.div>

            {/* CSS columns, not a grid: the groups are two to six rows long
                depending on the record, and a grid leaves a hole beside the
                short ones. */}
            <motion.div variants={rise} className="-mb-4 min-w-0 gap-x-12 sm:columns-2 md:-mb-10">
              {unitFactGroups(property, building, unit).map((group) => (
                <FactGroup key={group.title} {...group} />
              ))}
              {investment && (
                <FactGroup title="As an investment" rows={investment.facts}>
                  {investment.soldWith.length > 0 && (
                    <p>
                      These figures are for {unit.label} together with {investment.soldWith.join(', ')}
                      {investment.size ? `, ${investment.size} in all` : ''}.
                    </p>
                  )}
                  <Link to="/cap-properties" className={TEXT_LINK}>
                    All cap rate properties →
                  </Link>
                </FactGroup>
              )}
            </motion.div>
          </div>

          {canEnquire && (
            <motion.div
              variants={rise}
              className="mt-5 flex flex-col gap-3 border-t border-line pt-4 sm:flex-row md:mt-12 md:gap-6 sm:items-center sm:justify-between md:pt-10"
            >
              <p className="max-w-[46ch] font-body text-[16px] leading-relaxed text-content/70">
                Ask us about {title}: pricing, terms, or a time to see it.
              </p>
              <PrimePill href={enquireHref} onClick={enquire} className="w-full shrink-0 justify-between sm:w-auto sm:justify-start">
                Enquire about this unit
              </PrimePill>
            </motion.div>
          )}
        </motion.div>
      </section>

      <BuildingSection property={property} building={building} unit={unit} title={title} />

      {/* ── What else is free ────────────────────────────────── */}
      {nearby.length > 0 && (
        <section id="nearby" data-band="light" className="scroll-mt-24 bg-base px-gutter py-section md:py-24">
          <div className="mx-auto max-w-[1560px]">
            <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
              <div>
                <SectionTag>Available units</SectionTag>
                <h2 className={`mt-2 md:mt-6 max-w-[22ch] ${H2}`}>{isTenanted ? `Available now at ${name}` : `More space at ${name}`}</h2>
              </div>
              <Link to={propertyHref} className={TEXT_LINK}>
                See every unit →
              </Link>
            </div>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 md:mt-10 md:gap-5 xl:grid-cols-4">
              {nearby.map((item, i) => (
                <UnitCard
                  key={`${item.buildingLabel}/${item.unit.label}`}
                  // Two on a phone, where four stacked cards are three screens.
                  className={i > 1 ? 'max-sm:hidden' : ''}
                  property={property}
                  building={{ building: item.buildingLabel }}
                  unit={item.unit}
                />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ── The property's highlights ────────────────────────── */}
      {d.highlights?.heading && (
        <section id="spaces" data-band="light" className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-24">
          <div className="mx-auto grid max-w-[1560px] gap-4 md:gap-12 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
            <motion.div variants={rise} initial="hidden" whileInView="show" viewport={inViewOnce}>
              {/* Named for the property: these are its features, not claims
                  about this one unit. */}
              <SectionTag>About {name}</SectionTag>
              <h2 className={`mt-2 md:mt-6 ${H2}`}>{d.highlights.heading}</h2>
              <ReadMore lines={4} className="mt-2.5 max-w-[48ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-6 md:leading-[1.7] lg:max-w-[72ch]">
                <Prose text={d.highlights.body} />
              </ReadMore>
              <PrimePill
                href={propertyHref}
                onClick={(event) => {
                  event.preventDefault()
                  go(propertyHref)
                }}
                variant="outline"
                className="mt-4 md:mt-8"
              >
                View the property
              </PrimePill>
            </motion.div>
            <HighlightCards cards={d.highlights.cards} />
          </div>
        </section>
      )}

      <LocationSection property={property} name={name} />

      <ResourceSection property={property} label={t.resourcesLabel} heading={t.resourcesHeading} />
    </div>
  )
}

/** One group of facts as ruled rows, term left and value right. */
function FactGroup({ title, rows, children }) {
  return (
    <div className="mb-4 min-w-0 break-inside-avoid md:mb-10">
      <h3 className="font-display text-[1rem] font-bold tracking-[-0.01em] text-content md:text-[1.15rem]">{title}</h3>
      <dl className="mt-1.5 border-t border-line md:mt-3">
        {rows.map(([term, value]) => (
          <div key={term} className="flex items-baseline justify-between gap-6 border-b border-line py-1.5 md:py-3">
            <dt className="shrink-0 font-body text-[14px] text-content/65">{term}</dt>
            <dd className="min-w-0 break-words text-right font-body text-[15px] font-bold tabular-nums text-content">{value}</dd>
          </div>
        ))}
      </dl>
      {children && <div className="mt-3 font-body text-[14px] leading-relaxed text-content/65">{children}</div>}
    </div>
  )
}

/**
 * The building: the property page's own plan, opened in 2D on this unit, over
 * every unit in the building with its size and status.
 *
 * The same section on both pages, so a status, a colour or a control means one
 * thing across the site. A building with no model has its published sheet with
 * every unit pinned; with neither, the list stands alone, and a building with
 * nothing to draw and no other unit has no section.
 */
function BuildingSection({ property, building, unit, title }) {
  const kind = useMemo(() => unitPlanKind(property, building, unit), [property, building, unit])
  const home = useMemo(() => ({ building: building.building, unit: unit.label }), [building, unit])
  const units = getUnits(building)
  const rows = usePhoneLimit(units.length, 6, 'units')
  const [picked, setPicked] = useState(null)
  if (!kind && units.length < 2) return null

  const marked = kind === 'unit' || (kind === 'sheet' && unit.x != null && unit.y != null)
  const key = `${property.slug}/${home.building}/${home.unit}`

  return (
    <section id="floor-plans" data-band="light" className="scroll-mt-24 bg-surface-alt px-gutter py-section md:py-24">
      <div className="mx-auto max-w-[1560px]">
        <SectionTag>{building.building}</SectionTag>
        <h2 className={`mt-2 md:mt-6 max-w-[24ch] ${H2}`}>{marked ? `Where ${kind !== 'sheet' && picked ? unitTitle(picked) : title} sits` : `Inside ${building.building}`}</h2>

        {kind && (
          <div className="mt-4 md:mt-10">
            {kind === 'sheet' ? (
              <FloorPlanSection key={key} building={building} propertyId={property.id} offer={property.detail?.offer} home={unit.label} />
            ) : (
              <SiteModelSection key={key} property={property} home={home} onPick={setPicked} />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
              {!marked && <p className="font-body text-[14px] text-content/65">{title} is not marked on this plan yet.</p>}
              {building.planImage && (
                <a href={building.planImage} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>
                  Open the full-size plan
                  <ArrowSquareOut aria-hidden weight="bold" className="size-4" />
                </a>
              )}
            </div>
          </div>
        )}

        <h3 className="mt-5 font-display text-[1.05rem] md:mt-12 md:text-[1.15rem] font-bold tracking-[-0.01em] text-content">Every unit in {building.building}</h3>
        <ul className="mt-3 border-t border-line lg:columns-2 lg:gap-16">
          {units.map((u, i) => (
            <UnitRow
              key={`${u.label}-${u.index}`}
              className={u.index === unit.index ? '' : rows.item(i)}
              href={unitPath(property.slug, building.building, u.label)}
              unit={u}
              current={u.index === unit.index}
            />
          ))}
        </ul>
        {rows.button}
      </div>
    </section>
  )
}

function UnitRow({ unit, href, current, className = '' }) {
  const area = formatArea(unit.size)
  const body = (
    <>
      <span className="min-w-0">
        <span className="font-bold">{unitTitle(unit.label)}</span>
        {unit.tenant && <span className="text-content/60"> · {unit.tenant}</span>}
        {current && <span className="ml-3 font-body text-[12px] font-bold text-accent">This unit</span>}
      </span>
      <span className="flex shrink-0 items-center gap-3">
        {area && <span className="tabular-nums text-content/60">{area}</span>}
        <TenantMark unit={unit} className="h-8 w-16 p-1 max-sm:hidden" />
        <UnitTag unit={unit} />
      </span>
    </>
  )
  const row = 'flex min-h-11 items-center justify-between gap-4 py-1.5 font-body md:min-h-14 md:py-3 text-[15px] text-content'
  return (
    <li className={`break-inside-avoid border-b border-line ${className}`}>
      {current ? (
        <div aria-current="page" className={row}>
          {body}
        </div>
      ) : (
        <Link to={href} className={`${row} transition-colors hover:text-accent focus-visible:outline-2 focus-visible:outline-accent`}>
          {body}
        </Link>
      )}
    </li>
  )
}

/** Where the property is: its address and copy, what is around it, and the map. */
function LocationSection({ property, name }) {
  const { location, neighborhoods } = property.detail ?? {}
  const query = neighborhoods?.mapQuery || property.address
  if (!query) return null
  const areas = (neighborhoods?.items ?? []).filter((area) => area?.name)

  return (
    <section id="location" data-band="light" className="scroll-mt-24 bg-base px-gutter py-section md:py-24">
      <div className="mx-auto grid max-w-[1560px] grid-cols-1 gap-4 md:gap-12 lg:grid-cols-2 lg:gap-20">
        <div className="min-w-0">
          <SectionTag>Location</SectionTag>
          <h2 className={`mt-2 md:mt-6 max-w-[22ch] ${H2}`}>{location?.heading || `Find ${name}`}</h2>
          {property.address && <p className="mt-2 font-body text-[15px] font-bold md:mt-5 md:text-[17px] text-content">{property.address}</p>}
          {location?.body && (
            <ReadMore lines={4} className="mt-2 max-w-[62ch] font-body text-[16px] leading-[1.6] text-content/70 md:mt-4 md:leading-[1.7]">
              <Prose text={location.body} />
            </ReadMore>
          )}
          {areas.length > 0 && (
            <ul className="mt-4 border-t border-line md:mt-8">
              {areas.map((area) => (
                <li key={area.name} className="border-b border-line py-2 md:py-4">
                  <span className="font-display text-[1rem] font-bold text-content md:text-[1.05rem]">{area.name}</span>
                  {area.note && <span className="mt-0.5 block max-w-[60ch] font-body text-[14px] leading-normal text-content/70 max-md:line-clamp-2 md:mt-1 md:text-[15px] md:leading-relaxed">{area.note}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex min-w-0 flex-col">
          {/* Treated as the property page treats it: desaturated on the light
              ground, inverted in dark mode, where Google offers no dark map. */}
          <div className="h-[190px] overflow-hidden rounded-2xl border border-line md:h-[420px] lg:h-auto lg:min-h-[420px] lg:flex-1">
            <iframe
              title={`Map of ${name}`}
              src={`https://www.google.com/maps?q=${encodeURIComponent(query)}&output=embed`}
              className="size-full grayscale dark:invert-[0.92]"
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
          <a
            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`}
            target="_blank"
            rel="noopener noreferrer"
            className={`mt-3 w-fit ${TEXT_LINK}`}
          >
            Get directions
            <ArrowSquareOut aria-hidden weight="bold" className="size-4" />
          </a>
        </div>
      </div>
    </section>
  )
}
