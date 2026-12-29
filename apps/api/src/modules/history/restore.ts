import { PRIVATE_FIELDS, filled, privateIn, same } from '../properties/editor-view';
import { toPublicUnit } from '../properties/public-property';
import { TRACKED_FIELDS } from '../tracker-sync/tracker-merge';

type Row = Record<string, any>;
const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const norm = (value: unknown) => String(value ?? '').trim().toLowerCase();

const buildingsOf = (detail: unknown): Row[] => {
  const list = isObject(detail) && isObject(detail.floorPlans) ? detail.floorPlans.buildings : null;
  return Array.isArray(list) ? list.filter(isObject) : [];
};
const unitsOf = (building: Row): Row[] => (Array.isArray(building.unitList) ? building.unitList.filter(isObject) : []);
const trackerKey = (unit: Row) => [...(unit.trackerUnitIds ?? [])].sort().join('+');

/** What the tracker feeds this unit now, on a unit as it was. An editor's own values stay as they were then. */
function withCurrentTracker(then: Row, now: Row): Row {
  const next: Row = { ...then, trackerUnitIds: now.trackerUnitIds, tracker: now.tracker };
  if (then.trackerSync === false) return next;
  const values = isObject(now.tracker?.values) ? now.tracker.values : {};
  for (const field of TRACKED_FIELDS) {
    if (field in values && !(then.trackerOverrides ?? []).includes(field)) next[field] = values[field];
  }
  return withoutNewFigures(then, now, next);
}

/**
 * Takes out a price or name that was private in either version and would be public in this
 * mix of the two: last year's rent on a unit that is to let again, or today's sale price on
 * one the older version called available. Where the tracker has an asking price, that is used.
 */
function withoutNewFigures(then: Row, now: Row, next: Row): Row {
  const values: Row = isObject(now.tracker?.values) ? now.tracker.values : {};
  const asking = toPublicUnit({ ...values, status: values.status ?? now.status });
  const shownThen = toPublicUnit(then);
  const shown = toPublicUnit(next);
  const overrides = new Set<string>(next.trackerOverrides ?? []);
  const out: Row = { ...next };
  for (const field of PRIVATE_FIELDS) {
    if (!filled(shown[field])) continue;
    if (filled(shownThen[field]) && same(field, shownThen[field], shown[field])) continue;
    const offered = filled(asking[field]);
    if (offered && same(field, asking[field], shown[field])) continue;
    const wasPrivate = (unit: Row) => privateIn(unit).includes(field) && same(field, unit[field], shown[field]);
    if (!wasPrivate(then) && !wasPrivate(now) && !same(field, values[field], shown[field])) continue;

    if (offered) {
      out[field] = asking[field];
      overrides.delete(field);
    } else {
      delete out[field];
      // Or the next push would write it back.
      if (field in values) overrides.add(field);
      else overrides.delete(field);
    }
  }
  if (overrides.size || next.trackerOverrides) out.trackerOverrides = [...overrides];
  return out;
}

/**
 * An earlier `detail`, brought up to date with what Prime Tracker has said since.
 *
 * Restoring last week's page text must not bring back last week's prices, or mark a
 * unit available that was sold on Tuesday. So a unit the tracker feeds takes its
 * current status, size, tenant and prices, and a unit the tracker has added since is
 * kept. Everything an editor owns — photographs, wording, pins, 3D tags — is as it was.
 */
export function restoredDetail(then: unknown, now: unknown): Row {
  if (!isObject(then)) return {};
  const current = buildingsOf(now);
  if (!buildingsOf(then).length && !current.length) return then;

  const unitNow = new Map<string, Row>();
  for (const building of current) for (const unit of unitsOf(building)) if (trackerKey(unit)) unitNow.set(trackerKey(unit), unit);
  const kept = new Set<string>();

  const buildings = buildingsOf(then).map((building) => {
    const match = current.find((b) =>
      building.trackerBuildingId ? b.trackerBuildingId === building.trackerBuildingId : norm(b.building) === norm(building.building),
    );
    const next: Row = { ...building };
    if (Array.isArray(building.unitList)) {
      next.unitList = building.unitList.map((unit: unknown) => {
        const live = isObject(unit) && trackerKey(unit) ? unitNow.get(trackerKey(unit)) : undefined;
        if (!live || !isObject(unit)) return unit;
        kept.add(trackerKey(unit));
        return withCurrentTracker(unit, live);
      });
    }
    if (match) {
      for (const key of ['trackerBuildingId', 'tracker']) if (match[key] !== undefined) next[key] = match[key];
    }
    return { next, match };
  });

  // Units the tracker has added, or renumbered into new ones, since that version.
  for (const { next, match } of buildings) {
    if (!match) continue;
    const added = unitsOf(match).filter((unit) => trackerKey(unit) && !kept.has(trackerKey(unit)));
    // One that was split or combined since carries ids the older row also holds: the
    // current row replaces it rather than listing the same space twice.
    const ids = new Set(added.flatMap((unit) => unit.trackerUnitIds as string[]));
    if (!added.length) continue;
    const older = unitsOf(next).filter((unit) => !(unit.trackerUnitIds ?? []).some((id: string) => ids.has(id)));
    next.unitList = [...older, ...added];
  }

  const known = new Set(buildings.map(({ match }) => match).filter(Boolean));
  const addedBuildings = current.filter((building) => building.trackerBuildingId && !known.has(building));

  const out: Row = {
    ...then,
    floorPlans: { ...(isObject(then.floorPlans) ? then.floorPlans : {}), buildings: [...buildings.map(({ next }) => next), ...addedBuildings] },
  };
  // Counts the sync writes beside the units.
  if (isObject(now)) for (const key of Object.keys(now)) if (key.startsWith('tracker')) out[key] = now[key];
  return out;
}
