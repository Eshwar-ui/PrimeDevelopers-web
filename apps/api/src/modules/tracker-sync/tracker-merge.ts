/**
 * Merges a Prime Tracker project snapshot into a property's floor plans.
 *
 * Pure on purpose: no Prisma, no Nest. Everything the sync decides — which row
 * is which, what changes, what is refused — is decided here, so all of it can
 * be tested without a database. See docs/tracker-sync-and-aws-plan.md.
 *
 * The tracker owns a unit row's label and everything under `row.tracker`, and
 * *feeds* its status, size, tenant (for leased units) and prices
 * (TRACKED_FIELDS). Everything else on the row — photographs, pins, logo, clear
 * height, description, and whether it is shown on the website at all
 * (`hidden`) — belongs to the website and is carried over untouched, including
 * when the tracker renumbers a unit, moves it to another building, or splits
 * or combines units.
 *
 * A fed field is the tracker's only until an editor says otherwise, per unit:
 * - `trackerSync: false` — the unit is still linked to its tracker units (so a
 *   renumbering, split or combine still carries its photographs), but none of
 *   its fed fields is written;
 * - `trackerOverrides: [field, …]` — the fields the editor changed away from
 *   the tracker's value (the admin works the list out; see
 *   apps/web/src/admin/unitChecks.js). Those are left alone, the rest follow.
 * What the tracker last said is kept in `row.tracker.values` either way, so the
 * admin can show it and put it back.
 */

/** Prime Tracker's `UnitStatus` enum, verbatim. */
export const TRACKER_UNIT_STATUSES = [
  'AVAILABLE',
  'UNDER_CONTRACT',
  'LEASE_PENDING',
  'LEASED',
  'OCCUPIED',
  'SOLD',
  'UNDER_CONSTRUCTION',
] as const;
export type TrackerUnitStatus = (typeof TRACKER_UNIT_STATUSES)[number];

/** Snapshot versions this file merges. Versions 2 and 3 only add optional fields. */
export const SNAPSHOT_VERSIONS = [1, 2, 3] as const;

export type WebsiteUnitStatus = 'available' | 'leased' | 'coming-soon' | 'sold' | 'under-contract';

/**
 * Seven tracker states onto the website's (apps/web/src/lib/unitStatus.js). The
 * website's sixth, "for sale with tenant", has no tracker state: an editor sets it.
 *
 * The two pending states show as taken: a unit with a signed LOI or a lease out
 * for signature is spoken for, and advertising it invites an enquiry the team
 * has to turn away. "Under contract" is the client's own wording for the first
 * (units checklist, 25 Dec 2026).
 */
export const STATUS_MAP: Record<TrackerUnitStatus, WebsiteUnitStatus> = {
  AVAILABLE: 'available',
  UNDER_CONSTRUCTION: 'coming-soon',
  LEASED: 'leased',
  OCCUPIED: 'leased',
  LEASE_PENDING: 'leased',
  SOLD: 'sold',
  UNDER_CONTRACT: 'under-contract',
};

/**
 * Null for a status a newer tracker added that this file does not know yet.
 * Never a default: reading an unknown status as "available" would advertise a
 * unit the tracker may already have taken.
 */
const websiteStatusOf = (status: string): WebsiteUnitStatus | null =>
  Object.prototype.hasOwnProperty.call(STATUS_MAP, status) ? STATUS_MAP[status as TrackerUnitStatus] : null;

export interface SnapshotUnit {
  id: string;
  unitNumber: string;
  /** A `TrackerUnitStatus`, or one a newer tracker added — see `unknownStatus`. */
  status: string;
  sqft: number | null;
  /** `LEASE:<ref>` or `SALE:<ref>` when let or sold together with other units. */
  dealRef: string | null;
  /** Tenant brand of the active lease. Never a buyer. */
  occupant: string | null;

  // Version 2. All optional, so a version 1 snapshot is merged exactly as before.

  /**
   * Every unit in the same deal, this one included, whatever each one's status.
   * Accepted but not matched on: deal partners are different units, and taking
   * media from a partner renumbered at the same time swapped their photographs.
   */
  dealUnitIds?: string[];
  /** Units combined into this one. Combining mints a new tracker id; these say what it continues. */
  mergedFromIds?: string[];
  unitType?: string | null;
  /**
   * Per sq ft per month, and the asking price: sent for units on the market
   * only. Written to the row as `leasePrice` (per sq ft per YEAR — the site
   * quotes rent annually) and `salePrice`. The public GET filters them by
   * status (public-property.ts), so a figure the tracker sends is not public
   * until the unit's status says it is an offer.
   */
  askingRent?: number | null;
  askingPrice?: number | null;
  availableSince?: string | null;

  // Version 3. Optional, so a version 1 or 2 snapshot is merged exactly as before.

  /** Per sq ft per month, of the lease in place. Sent for let units only; written as `leasePrice`. */
  leaseRent?: number | null;
  /** What the unit sold for. Sent for SOLD units only; written as `soldPrice`. */
  soldPrice?: number | null;
}

export interface SnapshotBuilding {
  id: string;
  name: string;
  units: SnapshotUnit[];
  /** Version 2. */
  totalSqft?: number | null;
  stories?: number | null;
}

export interface TrackerSnapshot {
  version: (typeof SNAPSHOT_VERSIONS)[number];
  generatedAt: string;
  project: { id: string; name: string; websiteSlug: string };
  buildings: SnapshotBuilding[];
}

/**
 * The unit-row fields the tracker feeds. A fed field follows the tracker unless
 * the unit opts out (`trackerSync: false`) or the editor overrode it
 * (`trackerOverrides`). Mirrored by TRACKED_FIELDS in
 * apps/web/src/admin/unitChecks.js.
 */
export const TRACKED_FIELDS = ['status', 'size', 'tenant', 'leasePrice', 'salePrice', 'soldPrice'] as const;
export type TrackedField = (typeof TRACKED_FIELDS)[number];

/**
 * What the tracker says each fed field should be, in the website's own terms
 * (status mapped, size and prices formatted). A field is absent when the tracker
 * has no opinion — no square footage, no price for this stage of the unit, a
 * sold unit's tenant — and the website's value is then left alone, never
 * blanked.
 */
export type TrackerValues = Partial<Record<TrackedField, string>>;

/**
 * What the sync last wrote about a row, under `row.tracker`. Written only by
 * the sync. The admin reads `values` to show what the tracker says and to put
 * it back; the public site reads none of it.
 */
export interface RowTrackerFields {
  ids: string[];
  /** The tracker's own unit numbers, joined with "+" like the label. */
  unitNumber: string;
  /** The tracker's status; for a row of units whose statuses differ, each one in unit order, joined with "+". */
  status: string;
  sqft: number | null;
  unitType: string | null;
  availableSince: string | null;
  /**
   * The tenant name the sync sent. A tenant equal to it is the sync's to clear;
   * any other was typed in the CMS and stays.
   */
  occupant: string | null;
  /** Absent on a row last synced before prices were fed; the next push adds it. */
  values?: TrackerValues;
  /**
   * The snapshot that last changed the values above. Not every push: the
   * hourly push must compare equal to what is stored, or it would be a write.
   */
  syncedAt: string;
}

/** A unit row as it sits in `detail.floorPlans.buildings[].unitList`. */
export type WebsiteUnit = Record<string, any> & {
  label?: string;
  status?: string;
  trackerUnitIds?: string[];
  tracker?: RowTrackerFields;
  /** False: the editor turned the tracker's data off for this unit. Absent or true: it feeds the fed fields. */
  trackerSync?: boolean;
  /** Fed fields the editor changed away from the tracker's value. */
  trackerOverrides?: string[];
  /**
   * This row holds part of a deal and stays a row of its own. Units bought
   * together share a row by default, but Centro 101–106 is one sale and four
   * businesses, each with its own tag and logo.
   */
  trackerSplit?: boolean;
  /**
   * Added in the website's admin to a tracker-linked building, for a unit the
   * tracker does not list. The sync keeps it as it is and never removes it. If
   * the tracker later lists the same unit, the row is adopted like any other
   * (photographs and pin kept) and this flag is dropped.
   */
  websiteOnly?: boolean;
};

export type WebsiteBuilding = Record<string, any> & {
  building?: string;
  number?: string;
  unitList?: WebsiteUnit[];
  /** The tracker building this one mirrors, stored on its first match and matched on first ever after. */
  trackerBuildingId?: string;
  /** A per-building model: `bindings` maps mesh name → unit label (apps/web/src/lib/units.js). */
  model?: Record<string, any> & { url?: string; bindings?: Record<string, string>; meshNames?: string[] };
};

/**
 * `detail.siteModel`, keyed by mesh name (apps/web/src/lib/siteModel.js).
 * `unitBindings` holds a building and unit label; `buildingBindings` a building
 * label, which a unit-tagged shape always has too — its building's —
 * because `bindSiteMeshes()` writes both.
 */
export type SiteModel = Record<string, any> & {
  unitBindings?: Record<string, SiteUnitBinding>;
  buildingBindings?: Record<string, string>;
};

export type SiteUnitBinding = Record<string, any> & {
  buildingLabel?: string;
  unitLabel?: string;
  /**
   * Written by the sync on a shape it moves onto a row of several units: the
   * tracker unit the shape was before, so that when the row splits again it
   * goes back to that unit and not to the first half. Re-tagging the shape in
   * the admin drops it.
   */
  trackerUnitId?: string;
};

export interface Totals {
  /** The column is called `buildings` but holds the total UNIT count. */
  buildings: number;
  sold: number;
  available: number;
}

/**
 * `detail.trackerCounts`: every unit in the snapshot by the tracker's own
 * status, matched to a website building or not.
 *
 * Stored, not shown. The headline totals still count "sold" as every unit that
 * is not available, so UNDER_CONTRACT and LEASE_PENDING (and
 * UNDER_CONSTRUCTION) count as taken, while the tracker's own header counts
 * SOLD + LEASED + OCCUPIED. Which is right for UNDER_CONTRACT and
 * LEASE_PENDING is the client's call; until it is made the headline keeps its
 * formula, so nothing visible changes, and these counts let it follow the
 * decision without another push.
 */
export interface TrackerCounts {
  units: number;
  /** All seven tracker statuses, plus any a newer tracker sent. */
  byStatus: Record<string, number>;
}

export interface RemovedRow {
  label: string;
  photos: number;
  /** Has a 2D placement pin (x/y). */
  pinned: boolean;
  /** A 3D shape is bound to it. The binding is left as it is: render ignores a stale one. */
  bound: boolean;
}

export interface BuildingReport {
  building: string;
  trackerBuilding: string;
  trackerBuildingId: string;
  matchedBy: 'id' | 'name' | 'number';
  added: string[];
  removed: RemovedRow[];
  /**
   * Rows whose units now sit in another row: one side of a split or a combine.
   * Photographs, description and pin go with them; `dropped` lists the website
   * fields the rows they went into do not have — a logo, a link, a second pin —
   * so the loss is visible.
   */
  absorbed: { label: string; into: string[]; dropped: string[] }[];
  /** `pinCleared`: its 2D pin was a point on the old building's plan, so it was cleared. */
  movedIn: { label: string; from: string; pinCleared: boolean }[];
  movedOut: { label: string; to: string }[];
  relabelled: { from: string; to: string }[];
  statusChanged: { label: string; from: string; to: string }[];
  /** Rows that took photographs, a description, a pin or a `hidden` flag from the rows they continue. */
  carried: { label: string; from: string[] }[];
  /** Rows with a status this file does not know. `kept` is the status left on the row; null means it was not created. */
  unknownStatus: { label: string; status: string; kept: string | null }[];
  units: number;
  available: number;
}

export interface UnmatchedTrackerBuilding {
  id: string;
  name: string;
  units: number;
  available: number;
  rows: string[];
}

/** A website building whose stored `trackerBuildingId` matched nothing. Left as it is and still counted. */
export interface StaleLink {
  building: string;
  trackerBuildingId: string;
  reason: 'not-in-snapshot' | 'claimed-by-another-building';
}

export interface Rebound {
  mesh: string;
  /** "site" for `detail.siteModel`, else the building whose own model it is. */
  model: string;
  from: string;
  to: string;
}

/**
 * A 3D shape the sync could not re-point, which shows as its building until it
 * is tagged again.
 */
export interface Stranded {
  mesh: string;
  /** As in `Rebound`. */
  model: string;
  from: string;
  /** Where the row's units are now. */
  into: string[];
  /**
   * `split`: no one row holds its unit now — a shape tagged to the whole of a
   * row that split, which nothing says is which half's. Left on the old label.
   * `moved`: its unit went to another building, and the shape stays where it
   * is. A site shape loses its unit tag and keeps its building one; a shape in
   * a building's own model is left on the old label.
   */
  reason: 'split' | 'moved';
}

/** Tallies of the lists below, for the tracker's log line. */
export interface ReportCounts {
  added: number;
  removed: number;
  absorbed: number;
  moved: number;
  relabelled: number;
  statusChanged: number;
  rebound: number;
  stranded: number;
  unknownStatuses: number;
  unmatchedTrackerBuildings: number;
  unmatchedUnits: number;
  staleLinks: number;
  untouched: number;
}

export interface MergeReport {
  version: number;
  changed: boolean;
  buildings: BuildingReport[];
  /** Website buildings the tracker has no building for — left exactly as they were, and still counted. */
  untouched: string[];
  staleLinks: StaleLink[];
  /** Tracker buildings with no website building — never created; their units are counted in the totals. */
  unmatchedTrackerBuildings: UnmatchedTrackerBuilding[];
  /** 3D bindings re-pointed at a relabelled, moved, combined or split row. */
  rebound: Rebound[];
  stranded: Stranded[];
  trackerCounts: TrackerCounts;
  totals: { before: Totals; after: Totals };
  removedRows: number;
  existingRows: number;
  counts: ReportCounts;
  /** Everything that needs `force`, whether or not force was given. */
  refusals: string[];
  /** Set when this snapshot was refused: the refusals, unforced. */
  refused: string | null;
}

export interface MergeOptions {
  force?: boolean;
  /** `detail.siteModel`, whose bindings follow a relabelled, moved, combined or split row. */
  siteModel?: SiteModel | null;
  /** `detail.trackerCounts` as stored, so a push that changes nothing is not a write. */
  trackerCounts?: TrackerCounts | null;
}

export interface MergeResult {
  floorPlans: Record<string, any>;
  siteModel: SiteModel | null | undefined;
  trackerCounts: TrackerCounts;
  totals: Totals;
  report: MergeReport;
}

/**
 * A snapshot that would remove more than this share of the rows in the
 * buildings it touches — and more than MIN_REMOVALS_TO_GUARD rows — is refused
 * unless forced. Applied to each building as well as to the whole property: a
 * tracker query that silently lost one building's units must not empty that
 * building just because the property is large. A genuine clean-up is sent
 * again with `force`.
 */
export const MAX_REMOVAL_RATIO = 0.25;
export const MIN_REMOVALS_TO_GUARD = 3;

const norm = (value: unknown) => String(value ?? '').trim().toLowerCase();
const byNumber = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });
const unique = <T>(values: T[]) => [...new Set(values)];
const shares = (a: string[], b: string[]) => a.some((value) => b.includes(value));
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((value) => b.includes(value));

/**
 * JSON with every object's keys sorted. Postgres jsonb keeps keys in an order
 * of its own (shortest first), so a stored row and the same row freshly merged
 * differ in key order alone; comparing them as written would make every push a
 * write.
 */
const canonical = (value: unknown) =>
  JSON.stringify(value ?? null, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v,
  );

/**
 * One unit number as the website writes it. The tracker's numbers are typed by
 * hand, so "Unit 905", "Suite #101A", "#12" and "0906" are the units the
 * website calls 905, 101A, 12 and 906.
 */
const normalisePart = (part: string) =>
  part
    .trim()
    .replace(/^(?:(?:unit|suite)(?![a-z])[\s.:#-]*|#\s*)/i, '')
    .replace(/^0+(?=\d)/, '');

/** Same split as `unitLabelParts()` in apps/web/src/lib/units.js, with each part normalised. */
export const labelParts = (label: unknown) =>
  String(label ?? '')
    .split('+')
    .map(normalisePart)
    .filter(Boolean);

/** "Unit 203 + 0204" → "203+204": what the merge writes, and what it matches on. */
export const normaliseLabel = (label: unknown) => {
  const parts = labelParts(label);
  return parts.length ? parts.join('+') : String(label ?? '').trim();
};

const labelKey = (label: unknown) => norm(normaliseLabel(label));
const partsKey = (label: unknown) => labelParts(label).map(norm).sort(byNumber).join('+');
const overlaps = (a: unknown, b: unknown) => shares(labelParts(a).map(norm), labelParts(b).map(norm));

/**
 * Every field `makeUnit()` in apps/web/src/lib/units.js sets. A row created
 * here without one of them renders as a blank field in the admin's unit form.
 */
const blankUnit = (label: string): WebsiteUnit => ({
  label,
  status: 'available',
  tenant: '',
  size: '',
  clearHeight: '',
  rate: '',
  leasePrice: '',
  salePrice: '',
  soldPrice: '',
  frontage: '',
  description: '',
  x: null,
  y: null,
  logo: '',
  logoDark: false,
  offer: '',
  use: '',
  tags: [],
  images: [],
  tenantUrl: '',
  tenantCategory: '',
  facingRoad: '',
  hidden: false,
});

export interface TrackerRow {
  ids: string[];
  /** Units combined into this row's units (version 2). */
  mergedFromIds: string[];
  label: string;
  /** Null when a unit's status is one this file does not know. */
  status: WebsiteUnitStatus | null;
  sqft: number | null;
  occupant: string | null;
  units: SnapshotUnit[];
}

/**
 * One website row per tracker unit, except units let or sold together as one
 * deal, which share a row labelled "203+204" — the same grouping the tracker's
 * own "2 units leased together" applies.
 *
 * A deal whose members disagree on status is not grouped: one row can only
 * carry one status, and showing a vacant unit as leased because its neighbour
 * is would be worse than showing two rows. A unit whose status is unknown is
 * never grouped, for the same reason.
 *
 * `split` holds the labels of the website rows that keep to themselves
 * (`trackerSplit`): their units leave the deal's row for one of their own, and
 * whatever is left of the deal stays together.
 */
export function toRows(units: SnapshotUnit[], split: unknown[] = []): TrackerRow[] {
  const ownRow = new Map<string, string>();
  for (const label of split) for (const part of labelParts(label)) ownRow.set(norm(part), partsKey(label));
  const byDeal = new Map<string, SnapshotUnit[]>();
  const singles: SnapshotUnit[][] = [];

  for (const unit of units) {
    if (!unit.dealRef) {
      singles.push([unit]);
      continue;
    }
    const key = JSON.stringify([unit.dealRef, ownRow.get(norm(normaliseLabel(unit.unitNumber))) ?? '']);
    const members = byDeal.get(key) ?? [];
    members.push(unit);
    byDeal.set(key, members);
  }

  const groups: SnapshotUnit[][] = [];
  for (const members of byDeal.values()) {
    const statuses = members.map((m) => websiteStatusOf(m.status));
    if (members.length > 1 && !statuses.includes(null) && new Set(statuses).size === 1) groups.push(members);
    else singles.push(...members.map((m) => [m]));
  }

  return [...groups, ...singles]
    .map((members) => {
      const ordered = [...members].sort((a, b) => byNumber(normaliseLabel(a.unitNumber), normaliseLabel(b.unitNumber)));
      const ids = ordered.map((m) => m.id);
      const statuses = ordered.map((m) => websiteStatusOf(m.status));
      const sizes = ordered.map((m) => m.sqft);
      return {
        ids,
        mergedFromIds: unique(ordered.flatMap((m) => m.mergedFromIds ?? [])).filter((id) => !ids.includes(id)),
        label: ordered.map((m) => normaliseLabel(m.unitNumber)).join('+'),
        status: statuses.includes(null) ? null : statuses[0],
        // A partial sum would understate the space, so an unknown member makes
        // the whole row unknown and the website's own figure stays.
        sqft: sizes.every((s) => typeof s === 'number' && s > 0)
          ? (sizes as number[]).reduce((sum, s) => sum + s, 0)
          : null,
        occupant: ordered.map((m) => m.occupant?.trim()).find(Boolean) ?? null,
        units: ordered,
      };
    })
    .sort((a, b) => byNumber(a.label, b.label));
}

/** "Building 01", "Bldg 1" and "building-1" all read as the same name. */
const nameKey = (name: unknown) =>
  norm(name)
    .replace(/\bbldg\b/g, 'building')
    .replace(/[^a-z0-9]/g, '')
    .replace(/(\D)0+(\d)/g, '$1$2');

const numberKey = (value: unknown) => {
  const match = String(value ?? '').match(/(\d+)\s*$/);
  return match ? String(Number(match[1])) : null;
};

const buildingLabel = (building: WebsiteBuilding, index: number) => String(building.building ?? `#${index + 1}`);

/**
 * Website buildings to tracker buildings. The stored `trackerBuildingId` is
 * the mapping: once a building has matched it stays matched whatever either
 * side is renamed, and it never falls back to its name — a linked building
 * whose tracker building has gone is reported, not re-matched to whichever
 * building now has its name. Name, then number, is the first-time fallback for
 * buildings never linked.
 */
function pairBuildings(websiteBuildings: WebsiteBuilding[], trackerBuildings: SnapshotBuilding[]) {
  const pairs = new Map<number, { tracker: SnapshotBuilding; matchedBy: BuildingReport['matchedBy'] }>();
  const claimed = new Set<string>();
  const staleLinks: StaleLink[] = [];
  const duplicates = new Set<number>();

  websiteBuildings.forEach((website, index) => {
    const id = website.trackerBuildingId;
    if (!id) return;
    const tracker = trackerBuildings.find((t) => t.id === id);
    if (!tracker || claimed.has(id)) {
      // Claimed twice is a building duplicated in the CMS, link and all.
      const reason = tracker ? 'claimed-by-another-building' : 'not-in-snapshot';
      staleLinks.push({ building: buildingLabel(website, index), trackerBuildingId: id, reason });
      if (tracker) duplicates.add(index);
      return;
    }
    pairs.set(index, { tracker, matchedBy: 'id' });
    claimed.add(id);
  });

  const pass = (
    matchedBy: BuildingReport['matchedBy'],
    keyOf: (w: WebsiteBuilding) => string | null | undefined,
    trackerKey: (t: SnapshotBuilding) => string | null,
  ) => {
    websiteBuildings.forEach((website, index) => {
      if (pairs.has(index) || website.trackerBuildingId) return;
      const key = keyOf(website);
      if (!key) return;
      const candidates = trackerBuildings.filter((t) => !claimed.has(t.id) && trackerKey(t) === key);
      // An ambiguous match is no match: guessing which of two "Building 1"s
      // is meant would mirror one building's units onto another's plan.
      if (candidates.length !== 1) return;
      pairs.set(index, { tracker: candidates[0], matchedBy });
      claimed.add(candidates[0].id);
    });
  };

  pass('name', (w) => nameKey(w.building), (t) => nameKey(t.name));
  pass('number', (w) => numberKey(w.number) ?? numberKey(w.building), (t) => numberKey(t.name));

  return { pairs, unmatched: trackerBuildings.filter((t) => !claimed.has(t.id)), staleLinks, duplicates };
}

interface Prior {
  b: number;
  unit: WebsiteUnit;
}

interface Slot {
  b: number;
  row: TrackerRow;
}

const idsOf = (prior: Prior) => (Array.isArray(prior.unit.trackerUnitIds) ? prior.unit.trackerUnitIds : []);

/**
 * Whether a row carries on a prior row as the same thing: same building, same
 * label, and — once rows carry tracker ids — the same units. A first sync has
 * no ids to compare, so there the label decides.
 */
const continuesUnchanged = (prior: Prior, slot: Slot) =>
  prior.b === slot.b &&
  String(prior.unit.label ?? '') === slot.row.label &&
  (idsOf(prior).length === 0 || sameSet(idsOf(prior), slot.row.ids));

/**
 * Finds the existing row each tracker row continues, across every building
 * the snapshot touches, in passes so a weaker match can never take a row a
 * stronger one needs: shared tracker ids (same building first, then any, so a
 * moved unit keeps its photographs), the ids a combined unit was made from,
 * then — in the same building only — the same label, the same unit numbers in
 * any order or spacing, and finally any unit number in common (a split, or a
 * combine the tracker has no ids for yet).
 *
 * Labels and numbers only ever match a row that is not linked to a unit the
 * snapshot still has: once a row carries tracker ids, those decide. Otherwise
 * a unit taking a renumbered neighbour's old number would take its
 * photographs too.
 *
 * Then the donors: rows a new or renamed row takes media from — rows that
 * held its own units, or the units it was combined from. A row that continues
 * one prior row unchanged takes nothing, which is what keeps Building 2's 201
 * apart from its neighbour "201+202+203+204"; and a donor must itself be gone
 * or renamed, so a row that carries on as it was never gives its photographs
 * away. Deal partners are not donors: they are other units, and two partners
 * renumbered at once would otherwise swap photographs.
 */
function pairRows(
  websiteBuildings: WebsiteBuilding[],
  rowsByBuilding: Map<number, TrackerRow[]>,
  snapshotIds: string[],
) {
  const priors: Prior[] = [];
  const slots: Slot[] = [];
  for (const [b, rows] of rowsByBuilding) {
    for (const unit of websiteBuildings[b].unitList ?? []) priors.push({ b, unit });
    for (const row of rows) slots.push({ b, row });
  }

  const live = new Set(snapshotIds);
  const free = (prior: Prior) => !idsOf(prior).some((id) => live.has(id));

  const primaryOf = new Map<Slot, Prior>();
  const continuedBy = new Map<Prior, Slot>();

  const pass = (matches: (prior: Prior, slot: Slot) => boolean) => {
    for (const slot of slots) {
      if (primaryOf.has(slot)) continue;
      const prior = priors.find((p) => !continuedBy.has(p) && matches(p, slot));
      if (!prior) continue;
      primaryOf.set(slot, prior);
      continuedBy.set(prior, slot);
    }
  };

  pass((p, s) => p.b === s.b && shares(idsOf(p), s.row.ids));
  pass((p, s) => shares(idsOf(p), s.row.ids));
  pass((p, s) => shares(idsOf(p), s.row.mergedFromIds));
  const byLabel = (key: (label: unknown) => string) => (p: Prior, s: Slot) =>
    p.b === s.b && free(p) && key(p.unit.label) !== '' && key(p.unit.label) === key(s.row.label);
  pass(byLabel(labelKey));
  pass(byLabel(partsKey));
  pass((p, s) => p.b === s.b && free(p) && overlaps(p.unit.label, s.row.label));

  const donorsOf = new Map<Slot, Prior[]>();
  for (const slot of slots) {
    const primary = primaryOf.get(slot);
    if (primary && continuesUnchanged(primary, slot)) continue;
    // A row with an unknown status and nothing to continue is not created, so it takes nothing.
    if (!primary && slot.row.status === null) continue;
    const identity = [...slot.row.ids, ...slot.row.mergedFromIds];
    const donors = priors.filter((p) => {
      if (p === primary) return false;
      const next = continuedBy.get(p);
      if (next && continuesUnchanged(p, next)) return false;
      if (shares(idsOf(p), identity)) return true;
      return p.b === slot.b && free(p) && overlaps(p.unit.label, slot.row.label);
    });
    if (donors.length) donorsOf.set(slot, donors);
  }

  return { priors, slots, primaryOf, continuedBy, donorsOf };
}

const imagesOf = (unit: WebsiteUnit): string[] =>
  (Array.isArray(unit.images) ? unit.images : []).filter((url: unknown) => String(url ?? '').trim());

const photoCount = (unit: WebsiteUnit) => imagesOf(unit).length;

const hasPin = (unit: WebsiteUnit) => Number.isFinite(unit.x) && Number.isFinite(unit.y);

export interface Donor {
  unit: WebsiteUnit;
  givesPin: boolean;
}

/**
 * Photographs, description and pin from the rows this one continues under a
 * new identity — the other half of a split, the rest of a combine. Only into
 * what the row lacks: its own are never replaced or reordered. A pin only from
 * the same building, since it is a point on that building's plan, and only
 * from a row nothing there carries on: the row continuing a split keeps it,
 * and a second marker on the same spot would mark nothing.
 *
 * `hidden` is carried the other way round — switched on, never off. Splitting
 * or combining a suite an editor hid must not put any of its space on the
 * public site; the editor switches the new row on if they want it.
 */
function carryMedia(next: WebsiteUnit, donors: Donor[]): boolean {
  const own = imagesOf(next);
  const added: string[] = [];
  let carried = false;
  for (const { unit: donor, givesPin } of donors) {
    if (donor.hidden && !next.hidden) {
      next.hidden = true;
      carried = true;
    }
    for (const url of imagesOf(donor)) {
      if (!own.includes(url) && !added.includes(url)) added.push(url);
    }
    if (!String(next.description ?? '').trim() && String(donor.description ?? '').trim()) {
      next.description = donor.description;
      carried = true;
    }
    if (givesPin && !hasPin(next) && hasPin(donor)) {
      next.x = donor.x;
      next.y = donor.y;
      carried = true;
    }
  }
  if (added.length) next.images = [...(Array.isArray(next.images) ? next.images : []), ...added];
  return carried || added.length > 0;
}

/** One value when every unit of the row agrees on it, else null. */
const agreed = <T>(values: (T | null | undefined)[]): T | null => {
  const first = values[0] ?? null;
  return values.every((v) => (v ?? null) === first) ? first : null;
};

const trackerKeyOf = (t: Partial<RowTrackerFields> | undefined) =>
  JSON.stringify([t?.ids, t?.unitNumber, t?.status, t?.sqft, t?.unitType, t?.availableSince, t?.occupant, canonical(t?.values)]);

/** Tracker statuses on the market, the only ones whose asking figures mean anything. */
const ON_MARKET = new Set(['AVAILABLE', 'UNDER_CONSTRUCTION']);
/** Tracker statuses with a lease in place or about to be. */
const LET = new Set(['LEASED', 'OCCUPIED', 'LEASE_PENDING']);

const positive = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** "30", "30.5", "1250000" — plain, so the admin's text field and the filters read it as a number. */
const money = (value: number) => String(Math.round(value * 100) / 100);

/**
 * The row's rent per sq ft per YEAR. The tracker quotes it per month; the site
 * quotes rent annually ("$28 / SF / yr"). One figure only: units of a row with
 * different rents have no single rate, so the tracker has no opinion.
 */
function leasePriceOf(row: TrackerRow): string | undefined {
  const rents = row.units.map((u) => (ON_MARKET.has(u.status) ? u.askingRent : LET.has(u.status) ? u.leaseRent : null));
  if (!rents.every(positive) || new Set(rents).size !== 1) return undefined;
  return money(rents[0] * 12);
}

/** The row's total — a deal's units are priced separately, so they add up. Undefined unless every unit is priced. */
function totalOf(row: TrackerRow, priceOf: (unit: SnapshotUnit) => number | null | undefined): string | undefined {
  const prices = row.units.map(priceOf);
  return prices.every(positive) ? money((prices as number[]).reduce((sum, p) => sum + p, 0)) : undefined;
}

/**
 * The tenant is the tracker's only while a lease says who it is. A sold
 * unit's text is left to the website — the tracker's party there is a buyer,
 * which is never published, and an owner-occupier's trading name is the
 * website's to write. A row whose units are all LEASE_PENDING has no lease
 * in place: the tracker moves LEASED → LEASE_PENDING when a successor signs
 * while the sitting tenant leaves, so the name the sync wrote goes too — but
 * only that name. One typed in the CMS, which the sync never sent, stays.
 */
function tenantOf(row: TrackerRow, prior: WebsiteUnit | undefined): string | undefined {
  if (row.status === 'available' || row.status === 'coming-soon') return '';
  if (row.status !== 'leased') return undefined;
  if (row.occupant) return row.occupant;
  const pendingOnly = row.units.every((u) => u.status === 'LEASE_PENDING');
  const lastSent = prior?.tracker?.occupant ?? null;
  const syncWrote = lastSent !== null && prior?.tenant === lastSent;
  return pendingOnly && syncWrote ? '' : undefined;
}

/**
 * What the tracker says this row's fed fields are. Only where it knows:
 * blanking a size, price or status the site already has would be a loss, not
 * a mirror. An unknown status keeps the row's last one — see websiteStatusOf().
 */
function trackerValues(row: TrackerRow, prior: WebsiteUnit | undefined): TrackerValues {
  const values: Record<TrackedField, string | undefined> = {
    status: row.status ?? undefined,
    size: row.sqft !== null ? row.sqft.toLocaleString('en-US') : undefined,
    tenant: tenantOf(row, prior),
    leasePrice: leasePriceOf(row),
    salePrice: totalOf(row, (u) => (ON_MARKET.has(u.status) ? u.askingPrice : null)),
    soldPrice: totalOf(row, (u) => (u.status === 'SOLD' ? u.soldPrice : null)),
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as TrackerValues;
}

function trackerFields(
  row: TrackerRow,
  values: TrackerValues,
  previous: RowTrackerFields | undefined,
  syncedAt: string,
): RowTrackerFields {
  const fields = {
    ids: row.ids,
    unitNumber: row.units.map((u) => String(u.unitNumber).trim()).join('+'),
    status: unique(row.units.map((u) => u.status)).join('+'),
    sqft: row.sqft,
    unitType: agreed(row.units.map((u) => u.unitType)),
    availableSince: agreed(row.units.map((u) => u.availableSince)),
    occupant: row.occupant,
    values,
  };
  const unchanged = previous?.syncedAt && trackerKeyOf(previous) === trackerKeyOf(fields);
  return { ...fields, syncedAt: unchanged ? previous.syncedAt : syncedAt };
}

/** The statuses whose prices are an offer, and so public (PRICE_STATUSES in public-property.ts). */
const ON_OFFER = new Set(['', 'available', 'coming-soon']);
const PRICE_FIELDS = ['leasePrice', 'salePrice', 'soldPrice'] as const;

function mergeRow(prior: WebsiteUnit | undefined, row: TrackerRow, donors: Donor[], syncedAt: string) {
  const next: WebsiteUnit = {
    ...(prior ?? blankUnit(row.label)),
    label: row.label,
    trackerUnitIds: row.ids,
  };
  const carried = carryMedia(next, donors);

  // A unit the editor took off the tracker keeps every fed field as it is, and
  // so does a field the editor changed — but both stay linked, so the row is
  // still paired, relabelled and carried like any other.
  const values = trackerValues(row, prior);
  const follows = prior?.trackerSync !== false;
  const overridden = new Set<string>(Array.isArray(prior?.trackerOverrides) ? prior!.trackerOverrides : []);
  // A row typed in by hand and only now paired: "Show the price" was ticked for the figure
  // typed there, so what the tracker knows it went for does not take that figure's place.
  if (prior?.publishRate === true && follows && !(prior.trackerUnitIds ?? []).length && !ON_OFFER.has(values.status ?? prior.status ?? '')) {
    for (const field of PRICE_FIELDS) {
      if (values[field] !== undefined && String(values[field]).trim() !== String(prior[field] ?? '').trim()) overridden.add(field);
    }
    if (overridden.size) next.trackerOverrides = [...overridden];
  }
  for (const field of TRACKED_FIELDS) {
    const value = values[field];
    if (value !== undefined && follows && !overridden.has(field)) next[field] = value;
  }
  // A let row has a tenant field even where the tracker names nobody.
  if (row.status === 'leased') next.tenant ??= '';

  next.tracker = trackerFields(row, values, prior?.tracker, syncedAt);
  return { next, carried };
}

/**
 * Website-owned text fields of a row, as `makeUnit()` in apps/web/src/lib/units.js names them.
 * Not `hidden`: it is a flag, not text, and carryMedia() already puts it on
 * every row made from a hidden one, so an absorbed row never loses it.
 */
const WEBSITE_FIELDS = ['description', 'logo', 'rate', 'floor', 'frontage', 'tenantUrl', 'tenantCategory', 'facingRoad'];

/** The website fields of an absorbed row that none of the rows it went into kept. */
function droppedFields(absorbed: WebsiteUnit, into: WebsiteUnit[]): string[] {
  const text = (value: unknown) => String(value ?? '').trim();
  const dropped = WEBSITE_FIELDS.filter(
    (field) => text(absorbed[field]) && !into.some((unit) => text(unit[field]) === text(absorbed[field])),
  );
  if (hasPin(absorbed) && !into.some((unit) => unit.x === absorbed.x && unit.y === absorbed.y)) dropped.push('pin');
  return dropped;
}

const MESH_PREFIX = 'unit-';

/** The unit label a per-building model's mesh claims by name — `meshUnitLabel()` in apps/web/src/lib/units.js. */
const meshUnitLabel = (meshName: string) => {
  const name = String(meshName ?? '').trim();
  return name.toLowerCase().startsWith(MESH_PREFIX) ? name.slice(MESH_PREFIX.length).trim() : null;
};

const siteKey = (building: unknown, label: unknown) => `${norm(building)}::${norm(label)}`;

/** Whether any 3D shape, in the site model or the building's own, resolves to this row. */
function isBound(siteModel: SiteModel | null | undefined, building: WebsiteBuilding, label: unknown) {
  const key = siteKey(building.building, label);
  const site = Object.values(siteModel?.unitBindings ?? {}).some((b) => siteKey(b?.buildingLabel, b?.unitLabel) === key);
  if (site || !building.model?.url) return site;
  const explicit = Object.values(building.model.bindings ?? {}).some((l) => norm(l) === norm(label));
  const byName = (building.model.meshNames ?? []).some((mesh) => {
    const claimed = meshUnitLabel(mesh);
    return claimed !== null && norm(claimed) === norm(label) && !(mesh in (building.model?.bindings ?? {}));
  });
  return explicit || byName;
}

/**
 * Where one earlier row's units went, for its 3D shapes to follow: one row for
 * a relabel, a move or a combine, several for a split.
 */
interface Move {
  b: number;
  label: string;
  /** Its tracker ids. None for a row not linked yet, whose match was by label. */
  ids: string[];
  /** The rows that hold its units now, the one that continues it first. */
  to: Slot[];
  /** Every one of its units is in the one row `to` holds. */
  whole: boolean;
}

const holds = (slot: Slot, id: string) => slot.row.ids.includes(id) || slot.row.mergedFromIds.includes(id);

/**
 * The tracker unit one shape of a moved row is, or null when it was tagged to
 * the whole row. A shape is one unit when its row was one unit; when the sync
 * recorded which unit it was on moving it onto a combined row
 * (`trackerUnitId`); or when its name claims one (`unit-608`) — in a row of
 * several, the id in the same place as that number in the label, which is how
 * the sync writes both, in unit order.
 */
function unitOfShape(move: Move, recorded: unknown, claimed: string | null): string | null {
  if (typeof recorded === 'string' && move.ids.includes(recorded)) return recorded;
  if (move.ids.length === 1) return move.ids[0];
  const parts = labelParts(move.label).map(norm);
  const part = parts.length === 1 ? parts[0] : claimed === null ? null : norm(normaliseLabel(claimed));
  if (part === null || !parts.includes(part)) return null;
  if (move.ids.length === parts.length) return move.ids[parts.indexOf(part)];
  // Not linked yet: the unit of that number among the rows its units went to.
  return move.to.flatMap((s) => s.row.units).find((u) => norm(normaliseLabel(u.unitNumber)) === part)?.id ?? null;
}

/**
 * The row one shape of a moved row follows: the one holding its unit, or, for
 * a shape tagged to the whole row, the one row holding all of them. Null when
 * there is none, rather than a guess. After a split nothing says which half a
 * shape tagged to "606+608" is, and pointing both shapes at the first half lit
 * 608's shopfront as "606 · Leased".
 */
function follow(move: Move, recorded: unknown, claimed: string | null) {
  const unit = unitOfShape(move, recorded, claimed);
  const to = unit === null ? (move.whole ? move.to[0] : undefined) : move.to.find((s) => holds(s, unit));
  return to ? { to, unit } : null;
}

/**
 * Re-points the site model's unit bindings at the rows their units went to,
 * keyed as siteModel.js keys them (building label and unit label, trimmed and
 * lower-cased). Every binding is looked up once against the old labels, so two
 * units swapping numbers swap their shapes too. A shape moved onto a row of
 * several units records which unit it was, for the split that may follow.
 *
 * A shape never changes building. One whose unit went to another building
 * still stands in the old building's block — as the 2D pin was a point on its
 * plan — so it loses its unit tag and keeps a building one, which is what
 * `removeUnit` in `rekeySiteBindings()` (apps/web/src/lib/units.js) leaves. A
 * removed row's binding is left alone — reconcileSite() shows a stale one as
 * its building, and restoring the unit re-links its shape — and so is one a
 * split strands.
 */
function followSiteBindings(siteModel: SiteModel | null | undefined, moves: Move[], buildings: WebsiteBuilding[]) {
  const rebound: Rebound[] = [];
  const stranded: Stranded[] = [];
  if (!siteModel?.unitBindings || !moves.length) return { siteModel, rebound, stranded };

  const where = (slot: Slot) => `${buildings[slot.b].building ?? ''} / ${slot.row.label}`;
  const byKey = new Map(moves.map((m) => [siteKey(buildings[m.b].building, m.label), m]));
  const unitBindings: Record<string, SiteUnitBinding> = { ...siteModel.unitBindings };
  const buildingBindings: Record<string, string> = { ...siteModel.buildingBindings };
  let unbound = false;
  for (const [mesh, binding] of Object.entries(siteModel.unitBindings)) {
    const move = byKey.get(siteKey(binding?.buildingLabel, binding?.unitLabel));
    if (!move) continue;
    const from = `${binding.buildingLabel} / ${binding.unitLabel}`;
    const next = follow(move, binding.trackerUnitId, meshUnitLabel(mesh));
    if (!next) {
      stranded.push({ mesh, model: 'site', from, into: move.to.map(where), reason: 'split' });
      continue;
    }
    const buildingLabel = String(buildings[move.b].building ?? '');
    if (next.to.b !== move.b) {
      delete unitBindings[mesh];
      if (!norm(buildingBindings[mesh])) buildingBindings[mesh] = buildingLabel;
      stranded.push({ mesh, model: 'site', from, into: [where(next.to)], reason: 'moved' });
      unbound = true;
      continue;
    }
    const unitLabel = next.to.row.label;
    const trackerUnitId = next.unit !== null && next.to.row.ids.length > 1 ? next.unit : undefined;
    if (binding.buildingLabel === buildingLabel && binding.unitLabel === unitLabel && binding.trackerUnitId === trackerUnitId) {
      continue;
    }
    const { trackerUnitId: _recorded, ...rest } = binding;
    unitBindings[mesh] = { ...rest, buildingLabel, unitLabel, ...(trackerUnitId ? { trackerUnitId } : {}) };
    rebound.push({ mesh, model: 'site', from, to: where(next.to) });
  }
  if (!rebound.length && !unbound) return { siteModel, rebound, stranded };
  const next = { ...siteModel, unitBindings };
  return {
    siteModel: siteModel.buildingBindings || unbound ? { ...next, buildingBindings } : next,
    rebound,
    stranded,
  };
}

/**
 * The same for a building's own model, the way `applyUnitChange()` in
 * apps/web/src/lib/units.js does it: an explicit binding to the old label is
 * re-pointed, and a shape linked by name (`unit-605`) — which has nothing
 * stored to re-point — gets an explicit binding to the new one. The model
 * holds that building's shapes only, so one whose unit went to another
 * building is stranded rather than pointed across.
 */
function followModelBindings(building: WebsiteBuilding, b: number, moves: Move[], buildings: WebsiteBuilding[]) {
  const model = building.model;
  const rebound: Rebound[] = [];
  const stranded: Stranded[] = [];
  const byLabel = new Map(moves.filter((m) => m.b === b).map((m) => [norm(m.label), m]));
  if (!model?.url || !byLabel.size) return { model, rebound, stranded };

  const explicit = model.bindings ?? {};
  const byName = (model.meshNames ?? []).filter((mesh) => !(mesh in explicit) && meshUnitLabel(mesh) !== null);
  const shapes = [...Object.entries(explicit), ...byName.map((mesh) => [mesh, meshUnitLabel(mesh)!])];
  const bindings: Record<string, string> = { ...explicit };
  const where = String(building.building ?? '');
  const into = (slot: Slot) => (slot.b === b ? slot.row.label : `${buildings[slot.b].building ?? ''} / ${slot.row.label}`);
  for (const [mesh, label] of shapes) {
    const move = byLabel.get(norm(label));
    if (!move) continue;
    const next = follow(move, undefined, meshUnitLabel(mesh));
    if (!next || next.to.b !== b) {
      stranded.push({ mesh, model: where, from: String(label), into: move.to.map(into), reason: next ? 'moved' : 'split' });
      continue;
    }
    const to = next.to.row.label;
    if (mesh in explicit ? label === to : norm(label) === norm(to)) continue;
    bindings[mesh] = to;
    rebound.push({ mesh, model: where, from: String(label), to });
  }
  return { model: rebound.length ? { ...model, bindings } : model, rebound, stranded };
}

function countStatuses(snapshot: TrackerSnapshot): TrackerCounts {
  const byStatus: Record<string, number> = Object.fromEntries(TRACKER_UNIT_STATUSES.map((s) => [s, 0]));
  let units = 0;
  for (const building of snapshot.buildings) {
    for (const unit of building.units) {
      units++;
      byStatus[unit.status] = (byStatus[unit.status] ?? 0) + 1;
    }
  }
  return { units, byStatus };
}

const tooMany = (removed: number, existing: number) =>
  removed > MIN_REMOVALS_TO_GUARD && removed > existing * MAX_REMOVAL_RATIO;

export function mergeSnapshot(
  floorPlans: Record<string, any> | null | undefined,
  totalsBefore: Totals,
  snapshot: TrackerSnapshot,
  options: MergeOptions = {},
): MergeResult {
  const websiteBuildings: WebsiteBuilding[] = Array.isArray(floorPlans?.buildings) ? floorPlans!.buildings : [];
  const { pairs, unmatched, staleLinks, duplicates } = pairBuildings(websiteBuildings, snapshot.buildings);
  const syncedAt = snapshot.generatedAt;

  const rowsByBuilding = new Map<number, TrackerRow[]>();
  for (const [b, pair] of pairs) {
    const split = (websiteBuildings[b].unitList ?? []).filter((u) => u?.trackerSplit === true).map((u) => u.label);
    rowsByBuilding.set(b, toRows(pair.tracker.units, split));
  }
  const snapshotIds = snapshot.buildings.flatMap((b) => b.units.map((u) => u.id));
  const { priors, slots, primaryOf, continuedBy, donorsOf } = pairRows(websiteBuildings, rowsByBuilding, snapshotIds);

  const reports = new Map<number, BuildingReport>();
  const merged = new Map<Slot, WebsiteUnit>();
  const untouched: string[] = [];
  let totalUnits = 0;
  let totalAvailable = 0;

  const absorbedInto = new Map<Prior, Slot[]>();
  for (const [slot, donors] of donorsOf) {
    for (const donor of donors) {
      if (!continuedBy.has(donor)) absorbedInto.set(donor, [...(absorbedInto.get(donor) ?? []), slot]);
    }
  }

  const adopted = new Set<WebsiteUnit>([
    ...[...continuedBy.keys()].map((p) => p.unit),
    ...[...absorbedInto.keys()].map((p) => p.unit),
  ]);

  const buildings = websiteBuildings.map((building, b) => {
    const pair = pairs.get(b);
    if (!pair) {
      untouched.push(buildingLabel(building, b));
      // A copy of a matched building, link and all, is left as it is but not
      // counted: its tracker building's units are counted once, there.
      if (!duplicates.has(b)) {
        totalUnits += Number(building.units) || (building.unitList ?? []).length;
        totalAvailable += Number(building.available) || 0;
      }
      return building;
    }

    const report: BuildingReport = {
      building: String(building.building ?? ''),
      trackerBuilding: pair.tracker.name,
      trackerBuildingId: pair.tracker.id,
      matchedBy: pair.matchedBy,
      added: [],
      removed: [],
      absorbed: [],
      movedIn: [],
      movedOut: [],
      relabelled: [],
      statusChanged: [],
      carried: [],
      unknownStatus: [],
      units: 0,
      available: 0,
    };
    reports.set(b, report);

    const unitList: WebsiteUnit[] = [];
    for (const slot of slots.filter((s) => s.b === b)) {
      const { row } = slot;
      const primary = primaryOf.get(slot);
      const prior = primary?.unit;

      // Headline counts are in units, not rows: "203+204" counts as two. A
      // single tracker record named "201+202+203+204" counts as one, which is
      // how the tracker's own header arrives at its figure.
      report.units += row.ids.length;

      if (row.status === null) {
        const status = unique(row.units.map((u) => u.status).filter((s) => websiteStatusOf(s) === null)).join('+');
        report.unknownStatus.push({ label: row.label, status, kept: prior ? String(prior.status ?? '') : null });
        // Nothing to keep: held back until the status is one this file knows,
        // rather than published as something it may not be.
        if (!prior) continue;
      }

      let base = prior;
      if (!primary || !prior) report.added.push(row.label);
      else {
        if (primary.b !== b) {
          // Photographs and description travel with a moved unit; its pin is a
          // point on the old building's plan, so it does not.
          const pinCleared = hasPin(prior);
          if (pinCleared) base = { ...prior, x: null, y: null };
          const from = buildingLabel(websiteBuildings[primary.b], primary.b);
          report.movedIn.push({ label: row.label, from, pinCleared });
        }
        const was = String(prior.label ?? '');
        if (was !== row.label) report.relabelled.push({ from: was, to: row.label });
      }

      const donors = donorsOf.get(slot) ?? [];
      const { next, carried } = mergeRow(
        base,
        row,
        donors.map((d) => ({ unit: d.unit, givesPin: d.b === b && continuedBy.get(d)?.b !== d.b })),
        syncedAt,
      );
      // Read off the result, not the tracker's row: a unit the editor took off
      // the tracker, or whose status they set, keeps its own and did not change.
      if (prior && prior.status !== next.status) {
        report.statusChanged.push({ label: row.label, from: String(prior.status ?? ''), to: String(next.status ?? '') });
      }
      merged.set(slot, next);
      if (carried) report.carried.push({ label: row.label, from: donors.map((d) => String(d.unit.label ?? '')) });
      if (next.status === 'available') report.available += row.ids.length;
      // The tracker lists this unit now; it is no longer the website's alone.
      if (next.websiteOnly) delete next.websiteOnly;
      unitList.push(next);
    }

    // Units added on the website that the tracker does not list stay as they
    // are, after the tracker's rows. They are not in the tracker's headline counts.
    for (const unit of building.unitList ?? []) {
      if (unit.websiteOnly && !adopted.has(unit)) unitList.push(unit);
    }

    totalUnits += report.units;
    totalAvailable += report.available;

    return {
      ...building,
      trackerBuildingId: pair.tracker.id,
      unitList,
      units: report.units,
      available: report.available,
      tracker: {
        id: pair.tracker.id,
        name: pair.tracker.name,
        totalSqft: pair.tracker.totalSqft ?? null,
        stories: pair.tracker.stories ?? null,
      },
    } as WebsiteBuilding;
  });

  // What every prior row became: continued (perhaps moved), absorbed into
  // another row with its media, or removed.
  let removedRows = 0;
  let existingRows = 0;
  for (const prior of priors) {
    // A website-only unit the tracker never adopted is kept above, not removed.
    if (prior.unit.websiteOnly && !adopted.has(prior.unit)) continue;
    const report = reports.get(prior.b)!;
    const label = String(prior.unit.label ?? '');
    existingRows++;
    const next = continuedBy.get(prior);
    if (next) {
      if (next.b !== prior.b) report.movedOut.push({ label, to: buildingLabel(websiteBuildings[next.b], next.b) });
      continue;
    }
    const into = absorbedInto.get(prior);
    if (into) {
      report.absorbed.push({
        label,
        into: into.map((s) => s.row.label),
        dropped: droppedFields(prior.unit, into.map((s) => merged.get(s)).filter((u): u is WebsiteUnit => !!u)),
      });
      continue;
    }
    removedRows++;
    report.removed.push({
      label,
      photos: photoCount(prior.unit),
      pinned: hasPin(prior.unit),
      bound: isBound(options.siteModel, websiteBuildings[prior.b], label),
    });
  }

  // Where every earlier row's units went — the row continuing it, then the
  // rows that took its units — for its 3D shapes to follow. A row that
  // carries on in place has nothing to re-point.
  const heirs = new Map<Prior, Slot[]>();
  for (const [prior, slot] of continuedBy) heirs.set(prior, [slot]);
  for (const [slot, donors] of donorsOf) {
    for (const donor of donors) heirs.set(donor, [...(heirs.get(donor) ?? []), slot]);
  }
  const known = new Set([...snapshotIds, ...snapshot.buildings.flatMap((b) => b.units.flatMap((u) => u.mergedFromIds ?? []))]);
  const moves: Move[] = [];
  for (const [prior, to] of heirs) {
    const label = String(prior.unit.label ?? '');
    if (to.length === 1 && to[0].b === prior.b && to[0].row.label === label) continue;
    // Ids the snapshot knows nothing of say nothing about where the row went: it was matched by label.
    const ids = idsOf(prior).some((id) => known.has(id)) ? idsOf(prior) : [];
    moves.push({ b: prior.b, label, ids, to, whole: to.length === 1 && ids.every((id) => holds(to[0], id)) });
  }

  const site = followSiteBindings(options.siteModel, moves, websiteBuildings);
  const rebound = [...site.rebound];
  const stranded = [...site.stranded];
  for (const [b, building] of buildings.entries()) {
    if (!reports.has(b)) continue;
    const own = followModelBindings(building, b, moves, websiteBuildings);
    stranded.push(...own.stranded);
    if (own.rebound.length) {
      buildings[b] = { ...building, model: own.model };
      rebound.push(...own.rebound);
    }
  }

  // Tracker buildings with no website building are never created — a building
  // needs its plan artwork first — but their units are still the project's,
  // so the totals count them rather than shrinking.
  const unmatchedTrackerBuildings: UnmatchedTrackerBuilding[] = unmatched.map((tracker) => {
    const rows = toRows(tracker.units);
    const units = tracker.units.length;
    const available = tracker.units.filter((u) => websiteStatusOf(u.status) === 'available').length;
    totalUnits += units;
    totalAvailable += available;
    return { id: tracker.id, name: tracker.name, units, available, rows: rows.map((r) => r.label) };
  });

  // The headline keeps its formula — see TrackerCounts.
  const totals: Totals = {
    buildings: totalUnits,
    sold: totalUnits - totalAvailable,
    available: totalAvailable,
  };
  const trackerCounts = countStatuses(snapshot);

  const nextFloorPlans = Array.isArray(floorPlans?.buildings) ? { ...floorPlans, buildings } : floorPlans;
  const changed =
    canonical(nextFloorPlans) !== canonical(floorPlans) ||
    rebound.length > 0 ||
    site.siteModel !== options.siteModel ||
    canonical(trackerCounts) !== canonical(options.trackerCounts) ||
    totals.buildings !== totalsBefore.buildings ||
    totals.sold !== totalsBefore.sold ||
    totals.available !== totalsBefore.available;

  const refusals: string[] = [];
  const unmatchedWithUnits = unmatchedTrackerBuildings.filter((t) => t.units > 0);
  if (unmatchedWithUnits.length) {
    // A building with no units can lose nothing, so it is reported but does
    // not hold up the rest.
    const list = unmatchedWithUnits.map((t) => `${t.name} (${t.units} units)`).join(', ');
    refusals.push(
      websiteBuildings.length === 0
        ? `the property has no floor-plan buildings on the website, so ${list} would replace its totals`
        : `tracker buildings with no website building: ${list}`,
    );
  }
  for (const [b, report] of reports) {
    const existing = (websiteBuildings[b].unitList ?? []).length;
    if (tooMany(report.removed.length, existing)) {
      refusals.push(`would remove ${report.removed.length} of ${existing} unit rows in ${report.building}`);
    }
    if (report.removed.length && !(buildings[b].unitList ?? []).length) {
      refusals.push(`would empty ${report.building}`);
    }
    const kept = report.removed.filter((r) => r.photos > 0 || r.pinned);
    if (kept.length) {
      const what = (r: RemovedRow) => [r.photos ? `${r.photos} photos` : '', r.pinned ? 'pin' : ''].filter(Boolean).join(', ');
      const list = kept.map((r) => `${r.label} (${what(r)})`).join(', ');
      refusals.push(`would remove rows with photos or a pin in ${report.building}: ${list}`);
    }
  }
  if (tooMany(removedRows, existingRows)) {
    refusals.push(`would remove ${removedRows} of ${existingRows} unit rows`);
  }
  const refused = refusals.length && !options.force ? `${refusals.join('; ')}; resend with force to apply` : null;

  const buildingReports = [...reports.values()];
  const sum = (pick: (r: BuildingReport) => unknown[]) => buildingReports.reduce((n, r) => n + pick(r).length, 0);

  return {
    floorPlans: nextFloorPlans as Record<string, any>,
    siteModel: site.siteModel,
    trackerCounts,
    totals,
    report: {
      version: snapshot.version,
      changed,
      buildings: buildingReports,
      untouched,
      staleLinks,
      unmatchedTrackerBuildings,
      rebound,
      stranded,
      trackerCounts,
      totals: { before: totalsBefore, after: totals },
      removedRows,
      existingRows,
      counts: {
        added: sum((r) => r.added),
        removed: removedRows,
        absorbed: sum((r) => r.absorbed),
        moved: sum((r) => r.movedIn),
        relabelled: sum((r) => r.relabelled),
        statusChanged: sum((r) => r.statusChanged),
        rebound: rebound.length,
        stranded: stranded.length,
        unknownStatuses: sum((r) => r.unknownStatus),
        unmatchedTrackerBuildings: unmatchedTrackerBuildings.length,
        unmatchedUnits: unmatchedTrackerBuildings.reduce((n, t) => n + t.units, 0),
        staleLinks: staleLinks.length,
        untouched: untouched.length,
      },
      refusals,
      refused,
    },
  };
}
