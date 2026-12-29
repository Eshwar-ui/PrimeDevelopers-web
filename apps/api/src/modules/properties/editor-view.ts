import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { OPT_IN, toPublicUnit } from './public-property';
import { TRACKED_FIELDS } from '../tracker-sync/tracker-merge';

/**
 * A property as an editor who may see only what the public sees receives it, and
 * the way back.
 *
 * Such an editor works on the whole record — every unit, drafts included — but the
 * owner of a sold unit and what a let or sold space went for are taken out before
 * the record leaves this server. Each unit carries a `withheld` note in their place:
 * which unit it was, and which fields hold a saved value the editor cannot see. On
 * save the note is read back and those values are put in again, so an editor can
 * change a unit's photographs without erasing a price they never knew was there.
 *
 * What is private is decided by public-property.ts alone (`toPublicUnit`): a field
 * is withheld exactly when the public site would not show it.
 *
 * An editor can type a new value over a withheld one, or clear it. What they cannot
 * do is make a saved one public — by ticking "Show the price", or by marking a sold
 * unit available — because that would be the way to read it. Such a save is refused
 * with the reason.
 */

type Row = Record<string, any>;

const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
export const filled = (value: unknown) => String(value ?? '').trim() !== '';
const norm = (value: unknown) => String(value ?? '').trim().toLowerCase();

export const PRIVATE_FIELDS = ['tenant', 'tenantUrl', 'tenantCategory', 'rate', 'leasePrice', 'salePrice', 'soldPrice'] as const;
type PrivateField = (typeof PRIVATE_FIELDS)[number];

const FIELD_NAMES: Record<PrivateField, string> = {
  tenant: 'owner',
  tenantUrl: "owner's website",
  tenantCategory: "owner's category",
  rate: 'rate',
  leasePrice: 'lease price',
  salePrice: 'sale price',
  soldPrice: 'sold price',
};

/** What an editor asks for a value they cannot see: keep what is saved, or take Prime Tracker's. */
type Keep = 'saved' | 'tracker';

export interface Withheld {
  /** Which stored unit this is, whatever the editor renames or reorders. */
  ref: string;
  fields: Partial<Record<PrivateField, Keep>>;
  /** Fields where Prime Tracker has a value of its own that is withheld too. */
  tracker?: PrivateField[];
  /** Fields the editor typed over, or cleared, since the form loaded (admin/withheld.js). */
  replaced?: Partial<Record<PrivateField, Keep>>;
}

/** The fields of a unit the public site would not show, where it has something to show. */
export function privateIn(unit: Row): PrivateField[] {
  const shown = toPublicUnit(unit);
  return PRIVATE_FIELDS.filter((field) => filled(unit[field]) && !(field in shown));
}

const identity = (building: Row, unit: Row) =>
  createHash('sha256')
    .update(JSON.stringify([norm(building?.building), norm(unit?.label), [...(unit?.trackerUnitIds ?? [])].sort()]))
    .digest('hex')
    .slice(0, 12);

const buildingsOf = (detail: unknown): any[] =>
  isObject(detail) && isObject(detail.floorPlans) && Array.isArray(detail.floorPlans.buildings) ? detail.floorPlans.buildings : [];

function mapUnits(detail: Row, change: (unit: Row, building: Row, at: string) => Row): Row {
  const buildings = buildingsOf(detail);
  if (!buildings.length) return detail;
  return {
    ...detail,
    floorPlans: {
      ...detail.floorPlans,
      buildings: buildings.map((building, b) =>
        isObject(building) && Array.isArray(building.unitList)
          ? { ...building, unitList: building.unitList.map((unit: unknown, u: number) => (isObject(unit) ? change(unit, building, `${b}.${u}`) : unit)) }
          : building,
      ),
    },
  };
}

/**
 * Which of the tracker's own values are private: a buyer's price or a rent, by the
 * status the tracker gives the unit or the one the website shows. One the public
 * already reads on the unit itself is not.
 *
 * The unit's "Show the price" is not asked. It publishes the figure on the unit, and
 * an editor can tick it beside a figure of their own: that must not hand them the
 * tracker's.
 */
function privateTrackerValues(unit: Row): PrivateField[] {
  const values = unit.tracker?.values;
  if (!isObject(values)) return [];
  const shown = toPublicUnit(unit);
  const byTracker = toPublicUnit({ ...values, status: values.status ?? unit.status });
  const byWebsite = toPublicUnit({ ...values, status: unit.status });
  return PRIVATE_FIELDS.filter(
    (field) => filled(values[field]) && !(field in shown && same(field, shown[field], values[field])) && (!(field in byTracker) || !(field in byWebsite)),
  );
}

const NUMERIC = new Set<string>(['size', 'leasePrice', 'salePrice', 'soldPrice']);
const toNumber = (value: unknown) => {
  const text = String(value ?? '').trim();
  const n = Number(text.replace(/[^\d.]/g, ''));
  return text && Number.isFinite(n) ? n : null;
};

/** `sameTrackedValue()` in apps/web/src/admin/unitChecks.js. */
export function same(field: string, a: unknown, b: unknown): boolean {
  if (NUMERIC.has(field)) {
    const x = toNumber(a);
    const y = toNumber(b);
    if (x !== null && y !== null) return x === y;
  }
  return String(a ?? '').trim() === String(b ?? '').trim();
}

const capRateOf = (detail: unknown) =>
  isObject(detail) && isObject(detail.pricing) && isObject(detail.pricing.capRate) && Array.isArray(detail.pricing.capRate.rows)
    ? detail.pricing.capRate
    : null;

const withCapRows = (detail: Row, rows: unknown[]): Row => ({
  ...detail,
  pricing: { ...detail.pricing, capRate: { ...detail.pricing.capRate, rows } },
});

/** `detail` with everything the public site withholds taken out and noted. */
export function toEditorDetail(detail: unknown): Row {
  if (!isObject(detail)) return {};
  let out = mapUnits(detail, (unit, building, at) => {
    const fields = privateIn(unit);
    const fromTracker = privateTrackerValues(unit);
    const next: Row = { ...unit };
    for (const field of fields) delete next[field];
    if (isObject(unit.tracker)) {
      next.tracker = { ...unit.tracker };
      if (filled(unit.tracker.occupant) && !same('tenant', unit.tracker.occupant, toPublicUnit(unit).tenant)) delete next.tracker.occupant;
      if (isObject(unit.tracker.values)) {
        next.tracker.values = { ...unit.tracker.values };
        for (const field of fromTracker) delete next.tracker.values[field];
      }
    }
    const withheld: Withheld = {
      ref: `${at}.${identity(building, unit)}`,
      fields: Object.fromEntries(fields.map((field) => [field, 'saved' as const])),
      ...(fromTracker.length && { tracker: fromTracker }),
    };
    return { ...next, withheld };
  });

  // The rate sheet's tenant names, until the client has agreed to show them.
  const table = capRateOf(out);
  if (table && table.showTenantNames !== true) {
    out = withCapRows(
      out,
      table.rows.map((row: unknown, i: number) => {
        if (!isObject(row) || !filled(row.tenant)) return row;
        const { tenant: _tenant, ...rest } = row;
        return { ...rest, withheld: { ref: `${i}.${rowIdentity(row)}` } };
      }),
    );
  }
  return out;
}

const rowIdentity = (row: Row) => createHash('sha256').update(JSON.stringify([norm(row.unit), norm(row.businessType)])).digest('hex').slice(0, 12);

/** Whether `detail` came from someone who was sent the editor's copy, whatever they may see now. */
export function hasNotes(detail: unknown): boolean {
  let found = false;
  mapUnits(isObject(detail) ? detail : {}, (unit) => {
    if ('withheld' in unit) found = true;
    return unit;
  });
  return found || (capRateOf(detail)?.rows ?? []).some((row: unknown) => isObject(row) && 'withheld' in row);
}

export const toEditorProperty = <T extends Row>(property: T): T => ({ ...property, detail: toEditorDetail(property.detail) });

/**
 * What an editor saved, with every withheld value back in its place, ready to store.
 * Throws a 400 naming the units when the save would publish a value the editor
 * cannot see.
 */
export function fromEditorDetail(sent: unknown, stored: unknown): Row {
  if (!isObject(sent)) return {};
  const storedDetail = isObject(stored) ? stored : {};

  const byRef = new Map<string, Row>();
  const byIdentity = new Map<string, string[]>();
  mapUnits(storedDetail, (unit, building, at) => {
    const id = identity(building, unit);
    byRef.set(`${at}.${id}`, unit);
    byIdentity.set(id, [...(byIdentity.get(id) ?? []), `${at}.${id}`]);
    return unit;
  });
  const used = new Set<string>();

  /** The stored unit a note points at, even when units before it were added or removed since. */
  const find = (ref: unknown): Row | null => {
    const id = String(ref ?? '').split('.').pop() ?? '';
    const key = byRef.has(String(ref)) ? String(ref) : byIdentity.get(id)?.length === 1 ? byIdentity.get(id)![0] : null;
    if (!key || used.has(key)) return null;
    used.add(key);
    return byRef.get(key)!;
  };

  // Notes first, so a unit without one cannot take another's place below.
  const matched = new Map<string, Row | null>();
  mapUnits(sent, (unit, _building, at) => {
    if (isObject(unit.withheld)) matched.set(at, find(unit.withheld.ref));
    return unit;
  });

  const published: string[] = [];
  let out = mapUnits(sent, (unit, building, at) => {
    const { withheld: note, ...next } = unit as Row & { withheld?: Withheld };
    const where = `${String(building.building ?? '').trim() || 'a building'}, unit ${String(unit.label ?? '').trim() || '?'}`;

    let prior = matched.get(at) ?? null;
    if (!note) {
      // No note: a new unit — unless it is one that is stored, sent by something
      // that dropped the note. Its private values are kept rather than erased.
      const refs = byIdentity.get(identity(building, unit)) ?? [];
      prior = refs.length === 1 ? find(refs[0]) : null;
    }
    if (!prior) {
      if (note && (Object.keys(note.fields ?? {}).length || (next.trackerUnitIds ?? []).length)) {
        throw new BadRequestException(`${where} changed while you were editing it. Reload the page and make your change again.`);
      }
      // Nor may it say which tracker units it is: the next push would pair them, and
      // write what they sold for into a row the editor has opened to the public.
      delete next.tracker;
      delete next.trackerUnitIds;
      delete next.trackerOverrides;
      return next;
    }

    // What the sync wrote is the sync's: an editor's copy is missing parts of it.
    if (prior.tracker !== undefined) next.tracker = prior.tracker;
    else delete next.tracker;
    if (prior.trackerUnitIds !== undefined) next.trackerUnitIds = prior.trackerUnitIds;
    else delete next.trackerUnitIds;

    const values: Row = isObject(prior.tracker?.values) ? prior.tracker.values : {};
    const own = privateIn(prior);
    const hidden = new Set<PrivateField>([...own, ...privateTrackerValues(prior)]);
    const asked = isObject(note?.fields) ? note!.fields : {};
    const replaced = isObject(note?.replaced) ? note!.replaced : {};

    // Hidden now, but the form was never told so: it was entered after the form
    // loaded. What the form has there is not the editor's answer to it.
    if (note && own.some((field) => !(field in asked) && !(field in replaced))) {
      throw new BadRequestException(`${where} changed while you were editing it. Reload the page and make your change again.`);
    }

    const putBack: PrivateField[] = [];
    for (const field of hidden) {
      const keep = asked[field] ?? (field in next ? null : 'saved');
      if (keep === null) continue; // Typed over, or cleared.
      const value = keep === 'tracker' ? values[field] : prior[field];
      if (value === undefined) delete next[field];
      else {
        next[field] = value;
        if (filled(value)) putBack.push(field);
      }
    }

    // Which fields the editor changed away from the tracker. Worked out in the
    // browser for everything the editor can see (admin/unitChecks.js); done here
    // for the rest, or the next sync would write over a price typed today.
    if ((next.trackerUnitIds ?? []).length && next.trackerSync !== false) {
      const overrides = new Set<string>(next.trackerOverrides ?? []);
      for (const field of hidden) {
        if (!(TRACKED_FIELDS as readonly string[]).includes(field)) continue;
        if (isObject(prior.tracker?.values)) {
          if (!(field in values)) continue;
          if (same(field, next[field], values[field])) overrides.delete(field);
          else overrides.add(field);
        } else if (!same(field, next[field], prior[field])) {
          // Synced before the tracker's values were recorded: nothing to compare
          // with, so a field that was changed is taken as the editor's.
          overrides.add(field);
        }
      }
      if (overrides.size || next.trackerOverrides) next.trackerOverrides = [...overrides];
    }

    const shown = toPublicUnit(next);
    const exposed = putBack.filter((field) => field in shown);
    if (exposed.length) published.push(`${where} (${exposed.map((field) => FIELD_NAMES[field]).join(', ')})`);
    return next;
  });

  if (published.length) {
    throw new BadRequestException(
      `This would show a saved value you can't see on the website: ${published.slice(0, 5).join('; ')}${published.length > 5 ? ` and ${published.length - 5} more` : ''}. ` +
        'Type the value to show, or clear it, or ask someone who can see it to make this change.',
    );
  }

  const table = capRateOf(out);
  const storedRows: unknown[] = capRateOf(storedDetail)?.rows ?? [];
  if (table) {
    let names = 0;
    const rows = table.rows.map((row: unknown) => {
      if (!isObject(row)) return row;
      const { withheld: note, ...rest } = row;
      if (!isObject(note)) return rest;
      const [index, id] = String(note.ref ?? '').split('.');
      const candidates = storedRows.filter((r): r is Row => isObject(r) && rowIdentity(r) === id);
      const at = storedRows[Number(index)];
      const prior = isObject(at) && rowIdentity(at) === id ? at : candidates.length === 1 ? candidates[0] : null;
      if (!prior) throw new BadRequestException('The rate sheet changed while you were editing. Reload the page and make your change again.');
      names += 1;
      return { ...rest, tenant: prior.tenant };
    });
    if (names && table.showTenantNames === true) {
      throw new BadRequestException("The rate sheet has tenant names you can't see. Ask someone who can see them to show them on the website.");
    }
    out = withCapRows(out, rows);
  }
  return out;
}

/**
 * The units and fields `after` would show the public that `before` does not, among
 * the private ones. For restoring an earlier version, where nobody typed anything.
 */
export function newlyPublic(before: unknown, after: unknown): string[] {
  const shownIn = (detail: unknown) => {
    const found = new Set<string>();
    mapUnits(isObject(detail) ? detail : {}, (unit, building) => {
      const shown = toPublicUnit(unit);
      // An asking price or a sitting tenant is public by its status alone. What counts is
      // what shows only because someone ticked "show it", whichever status that is.
      const byStatus = toPublicUnit({ ...unit, [OPT_IN.tenant]: false, [OPT_IN.rate]: false });
      for (const field of PRIVATE_FIELDS) {
        if (filled(shown[field]) && !filled(byStatus[field])) found.add(`${String(building.building ?? '').trim()}, unit ${String(unit.label ?? '').trim()} (${FIELD_NAMES[field]})`);
      }
      return unit;
    });
    if (capRateOf(detail)?.showTenantNames === true) found.add('the rate sheet (tenant names)');
    return found;
  };
  const already = shownIn(before);
  return [...shownIn(after)].filter((item) => !already.has(item));
}
