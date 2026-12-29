// Editing the website from Prime Tracker: who is let in, what an editor who sees
// only the public's view is sent, what comes back, and what a restore keeps.
//
//   pnpm --filter @prime-developers/api test
import { assertSafeUrls } from '../src/common/validators/safe-urls';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Logger } from '@nestjs/common';
import {
  ADMIN_TOLERANCE_MS,
  NonceStore,
  SignedParts,
  bodyDigest,
  signAdmin,
  uploadDigest,
  verifyAdmin,
} from '../src/common/actor/tracker-admin-signature';
import { sign } from '../src/modules/tracker-sync/tracker-signature';
import { TrackerAdminAuth } from '../src/common/actor/tracker-admin';
import { parseActor } from '../src/common/actor/actor';
import { fromEditorDetail, hasNotes, newlyPublic, same, toEditorDetail } from '../src/modules/properties/editor-view';
import { toPublicDetail } from '../src/modules/properties/public-property';
import { restoredDetail } from '../src/modules/history/restore';
import { HistoryService, changedFields } from '../src/modules/history/history.service';
import { RestoreService } from '../src/modules/history/restore.service';
import { assertKnownSection } from '../src/modules/content/built-in-content';

Logger.overrideLogger(false);

const json = (value: unknown) => JSON.stringify(value);
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value));

// ── The signature ─────────────────────────────────────────────────────────

const SECRET = 'test-secret-for-both-sides';
const actorHeader = (actor: object) => Buffer.from(JSON.stringify(actor)).toString('base64url');
const VECTOR: SignedParts = {
  timestamp: '1798300000000',
  nonce: '7c0f6a0e-6f43-4b0e-9d0a-2f3f8c1f2b11',
  method: 'PATCH',
  target: '/api/admin/properties/4b0c43c4-31a1-4d7a-9a3b-7d2f0c1f5e10?x=1',
  actor: actorHeader({ id: 'u1', name: 'Edie Tor', manage: false }),
  digest: bodyDigest('{"name":"Centro Plaza"}'),
};

test('the signature matches the one Prime Tracker computes', () => {
  // The same vector is asserted in the tracker's website-admin-signature.spec.ts.
  assert.equal(signAdmin(SECRET, VECTOR), 'sha256=a99f0abff2012320550ffb957fe4672e3c994dc1066f557877e49bfd24ae6346');
});

test('every signed part counts, and so does the time', () => {
  const now = Number(VECTOR.timestamp);
  const signature = signAdmin(SECRET, VECTOR);
  assert.equal(verifyAdmin(SECRET, signature, VECTOR, now), null);
  for (const [key, value] of Object.entries({
    nonce: 'another',
    method: 'DELETE',
    target: '/api/admin/properties/other',
    actor: actorHeader({ id: 'u1', name: 'Edie Tor', manage: true }),
    digest: bodyDigest('{}'),
  })) {
    assert.equal(verifyAdmin(SECRET, signature, { ...VECTOR, [key]: value }, now), 'mismatch', key);
  }
  assert.equal(verifyAdmin('other', signature, VECTOR, now), 'mismatch');
  assert.equal(verifyAdmin(SECRET, signature, VECTOR, now + ADMIN_TOLERANCE_MS + 1), 'stale');
  assert.equal(verifyAdmin(SECRET, undefined, VECTOR, now), 'missing');
  assert.equal(verifyAdmin(SECRET, signature, { ...VECTOR, nonce: undefined }, now), 'missing');
});

test('a unit push cannot be passed off as an edit: the keys differ', () => {
  const pushed = sign(SECRET, VECTOR.timestamp, VECTOR.target, '{}');
  assert.equal(verifyAdmin(SECRET, pushed, VECTOR, Number(VECTOR.timestamp)), 'mismatch');
});

test('an id is good once, and forgotten once its request would be too old anyway', () => {
  const nonces = new NonceStore();
  assert.equal(nonces.claim('a', 1000), true);
  assert.equal(nonces.claim('a', 1001), false);
  assert.equal(nonces.claim('b', 1002), true);
  assert.equal(nonces.claim('a', 1000 + 2 * ADMIN_TOLERANCE_MS + 1), true);
});

/** A request as Express hands it to the guard. */
function request(over: Partial<SignedParts> & { body?: string; headers?: Record<string, string>; remote?: string; type?: string; signature?: string } = {}) {
  const body = over.body ?? '{"name":"Centro Plaza"}';
  const parts: SignedParts = { ...VECTOR, timestamp: String(Date.now()), nonce: `n-${Math.random()}`, digest: bodyDigest(body), ...over };
  const headers: Record<string, string> = {
    'x-prime-admin-signature': over.signature ?? signAdmin(SECRET, parts),
    'x-prime-admin-timestamp': parts.timestamp,
    'x-prime-admin-nonce': parts.nonce,
    'x-prime-admin-actor': parts.actor,
    'x-prime-admin-digest': parts.digest,
    ...over.headers,
  };
  return {
    method: parts.method,
    originalUrl: parts.target,
    path: parts.target,
    ip: '127.0.0.1',
    headers,
    header: (name: string) => headers[name.toLowerCase()],
    is: (type: string) => (over.type === type ? type : false),
    socket: { remoteAddress: over.remote ?? '127.0.0.1' },
    rawBody: Buffer.from(body),
  } as any;
}
const auth = (secret: string | undefined = SECRET) => new TrackerAdminAuth({ get: () => secret } as any);
const refused = (reason: RegExp) => (err: any) => err.getStatus() === 401 && reason.test(err.message);

test('a signed edit is let in as the person it names', () => {
  assert.deepEqual(auth().authenticate(request()), { id: 'u1', name: 'Edie Tor', email: null, manage: false, via: 'tracker' });
});

test('refused: from another machine, through nginx, repeated, another body, nobody named', () => {
  assert.throws(() => auth().authenticate(request({ remote: '10.0.0.4' })), refused(/not from this server/));
  assert.throws(() => auth().authenticate(request({ headers: { 'x-forwarded-for': '127.0.0.1' } })), refused(/not from this server/));
  assert.throws(() => auth().authenticate(request({ digest: bodyDigest('something else') })), refused(/body does not match/));
  assert.throws(() => auth().authenticate(request({ actor: actorHeader({ name: 'No id' }) })), refused(/no actor/));
  assert.throws(() => auth('').authenticate(request()), (err: any) => err.getStatus() === 503);
  const guard = auth();
  const once = request();
  guard.authenticate(once);
  assert.throws(() => guard.authenticate(once), refused(/repeated/));
});

test('an upload is admitted with its digest kept for the handler, which has the file', () => {
  const req = request({ type: 'multipart/form-data', digest: uploadDigest('properties/x', Buffer.from('file')) });
  auth().authenticate(req);
  assert.equal(req.trackerUploadDigest, uploadDigest('properties/x', Buffer.from('file')));
  assert.notEqual(uploadDigest('properties/x', Buffer.from('file')), uploadDigest('properties/y', Buffer.from('file')));
});

test('only a literal true makes a manager', () => {
  assert.equal(parseActor(actorHeader({ id: 'a', name: 'A', manage: 'true' }))?.manage, false);
  assert.equal(parseActor(actorHeader({ id: 'a', name: 'A', manage: true }))?.manage, true);
  assert.equal(parseActor('not json'), null);
});

// ── What an editor is sent, and what comes back ───────────────────────────

const unit = (label: string, over: object = {}) => ({ label, status: 'available', tenant: '', size: '1000', images: [], ...over });
const stored = () => ({
  tagline: 'Hello',
  floorPlans: {
    buildings: [
      {
        building: 'Building 6',
        trackerBuildingId: 'b6',
        unitList: [
          unit('601', {
            status: 'sold',
            tenant: 'Jane Q. Buyer',
            tenantUrl: 'https://jane.example',
            soldPrice: '610000',
            images: ['https://site.test/a.webp'],
            trackerUnitIds: ['t601'],
            tracker: { ids: ['t601'], status: 'SOLD', sqft: 1000, occupant: null, values: { status: 'sold', size: '1000', soldPrice: '610000' } },
          }),
          unit('602', {
            status: 'leased',
            tenant: 'Hello Coffee',
            leasePrice: '28',
            trackerUnitIds: ['t602'],
            tracker: { ids: ['t602'], status: 'OCCUPIED', occupant: 'Hello Coffee', values: { status: 'leased', tenant: 'Hello Coffee', leasePrice: '28' } },
          }),
          unit('603', { leasePrice: '32', trackerUnitIds: ['t603'], tracker: { ids: ['t603'], values: { status: 'available', leasePrice: '32' } } }),
        ],
      },
      { building: 'Building 7', unitList: [unit('601', { status: 'sold', tenant: 'Second Buyer', soldPrice: '700000' })] },
    ],
  },
  pricing: { capRate: { showTenantNames: false, rows: [{ unit: '601', businessType: 'Dental', tenant: 'Secret Dental' }, { unit: '602', businessType: 'Cafe' }] } },
});
const SECRETS = /Jane|jane\.example|610000|Second Buyer|700000|Secret Dental/;
const units = (detail: any, b = 0) => detail.floorPlans.buildings[b].unitList;
/** What the unit form does when a hidden field is typed in: noteTyped() in the tracker's website/admin/withheld.js. */
const typeOver = (u: any, field: string, value: string) => {
  const { [field]: was, ...fields } = u.withheld.fields;
  Object.assign(u, { [field]: value, withheld: { ...u.withheld, fields, replaced: { ...u.withheld.replaced, [field]: was } } });
};

test('an editor is sent exactly what the public can see, and told what is held back', () => {
  const view: any = toEditorDetail(stored());
  assert.doesNotMatch(json(view), SECRETS);
  assert.ok(!json(units(view)[1]).includes('28'), "a let unit's rent, from the website or the tracker");
  assert.deepEqual(units(view)[0].withheld.fields, { tenant: 'saved', tenantUrl: 'saved', soldPrice: 'saved' });
  assert.deepEqual(units(view)[0].withheld.tracker, ['soldPrice']);
  assert.equal(units(view)[1].tenant, 'Hello Coffee');
  assert.equal(units(view)[2].leasePrice, '32');
  assert.equal(units(view)[2].tracker.values.leasePrice, '32');
  // The same fields the public response leaves out, unit by unit.
  const shown: any = toPublicDetail(stored());
  for (const [i, u] of units(shown).entries()) {
    for (const field of ['tenant', 'tenantUrl', 'leasePrice', 'soldPrice']) assert.equal(units(view)[i][field] ?? '', u[field] ?? '', `${u.label} ${field}`);
  }
});

test('saving without touching anything stores exactly what was there', () => {
  // The link checker reads the body first, and the note names `tenantUrl` without holding one.
  assert.doesNotThrow(() => assertSafeUrls(toEditorDetail(stored()), 'this property'));
  assert.deepEqual(fromEditorDetail(toEditorDetail(stored()), stored()), stored());
});

test('an editor changes photographs, order and names, and the hidden values stay with their units', () => {
  const view: any = toEditorDetail(stored());
  const list = units(view);
  list[0].images.push('https://site.test/b.webp');
  list.unshift(unit('600'));
  list.reverse();
  view.floorPlans.buildings[1].building = 'Building 7A';
  view.floorPlans.buildings.reverse();
  const saved: any = fromEditorDetail(view, stored());
  const [seven, six] = saved.floorPlans.buildings;
  assert.equal(seven.unitList[0].tenant, 'Second Buyer');
  assert.deepEqual(six.unitList.map((u: any) => [u.label, u.tenant, u.soldPrice]), [
    ['603', '', undefined], ['602', 'Hello Coffee', undefined], ['601', 'Jane Q. Buyer', '610000'], ['600', '', undefined],
  ]);
  assert.equal(six.unitList[2].images.length, 2);
  assert.ok(!json(saved).includes('withheld'));
});

test('a new price typed over a hidden one is kept, marked as the editor’s, and hidden again', () => {
  const view: any = toEditorDetail(stored());
  typeOver(units(view)[0], 'soldPrice', '650000');
  const saved: any = fromEditorDetail(view, stored());
  assert.equal(units(saved)[0].soldPrice, '650000');
  assert.deepEqual(units(saved)[0].trackerOverrides, ['soldPrice']);
  assert.equal(units(saved)[0].tenant, 'Jane Q. Buyer');
  assert.equal(units(saved)[0].tracker.values.soldPrice, '610000');
  assert.ok(!json(toEditorDetail(saved)).includes('650000'));

  // And "replace my edits with the tracker's data" takes the tracker's again, unseen.
  const again: any = toEditorDetail(saved);
  units(again)[0].withheld.fields.soldPrice = 'tracker';
  const back: any = fromEditorDetail(again, saved);
  assert.equal(units(back)[0].soldPrice, '610000');
  assert.deepEqual(units(back)[0].trackerOverrides, []);
});

test('a hidden value can be cleared on purpose, and is never cleared by accident', () => {
  const view: any = toEditorDetail(stored());
  typeOver(units(view, 1)[0], 'tenant', '');
  const saved: any = fromEditorDetail(view, stored());
  assert.equal(units(saved, 1)[0].tenant, '');
  assert.equal(units(saved, 1)[0].soldPrice, '700000');

  const noNotes: any = toEditorDetail(stored());
  for (const b of noNotes.floorPlans.buildings) for (const u of b.unitList) delete u.withheld;
  assert.deepEqual(units(fromEditorDetail(noNotes, stored())), units(stored()));
});

test('an editor cannot publish a value they cannot see', () => {
  const refuse = (change: (view: any) => void, names: RegExp) => {
    const view: any = toEditorDetail(stored());
    change(view);
    assert.throws(() => fromEditorDetail(view, stored()), (err: any) => err.getStatus() === 400 && names.test(err.message) && !SECRETS.test(err.message));
  };
  refuse((v) => (units(v)[0].publishRate = true), /Building 6, unit 601 \(sold price\)/);
  refuse((v) => (units(v)[0].publishTenant = true), /owner, owner's website/);
  refuse((v) => (units(v)[1].status = 'available'), /unit 602 \(lease price\)/);
  refuse((v) => (units(v)[0].status = 'leased'), /unit 601 \(owner/);
  refuse((v) => (v.pricing.capRate.showTenantNames = true), /tenant names/);

  // Typed by the editor, it is theirs to publish.
  const view: any = toEditorDetail(stored());
  Object.assign(units(view)[1], { status: 'available', tenant: '' });
  typeOver(units(view)[1], 'leasePrice', '30');
  assert.equal(units(fromEditorDetail(view, stored()))[1].leasePrice, '30');
});

test('a note copied onto a second unit gives it nothing, and one for a unit since changed is refused', () => {
  const view: any = toEditorDetail(stored());
  units(view).push({ ...copy(units(view)[0]), label: '699' });
  assert.throws(() => fromEditorDetail(view, stored()), /changed while you were editing/);

  const gone: any = stored();
  gone.floorPlans.buildings[1].unitList = [];
  assert.throws(() => fromEditorDetail(toEditorDetail(stored()), gone), /changed while you were editing/);
});

test('a price entered after the form loaded is never taken for one the editor cleared', () => {
  const form: any = toEditorDetail(stored());
  const sold: any = stored();
  Object.assign(units(sold)[2], { status: 'sold', tenant: 'New Owner', soldPrice: '880000', leasePrice: '' });
  units(form)[2].images.push('https://site.test/c.webp');
  assert.throws(() => fromEditorDetail(form, sold), (err: any) => err.getStatus() === 400 && /unit 603 changed while you were editing/.test(err.message) && !/880000|New Owner/.test(err.message));
});

test('typing a price and showing it never hands over, or publishes, the tracker’s own', () => {
  const view: any = toEditorDetail(stored());
  typeOver(units(view)[0], 'soldPrice', '1');
  units(view)[0].publishRate = true;
  const saved: any = fromEditorDetail(view, stored());
  assert.equal(units(toPublicDetail(saved))[0].soldPrice, '1');
  const again: any = toEditorDetail(saved);
  assert.doesNotMatch(json(again), /610000/);
  assert.deepEqual(units(again)[0].withheld.tracker, ['soldPrice']);

  // Nor by saying the figure is not theirs, so that the next push replaces it.
  units(again)[0].trackerOverrides = [];
  assert.deepEqual(units(fromEditorDetail(again, saved))[0].trackerOverrides, ['soldPrice']);
});

test('a unit an editor adds is not paired with the tracker, whatever ids it carries', () => {
  const view: any = toEditorDetail(stored());
  const [old] = units(view).splice(0, 1);
  units(view).push(unit('601B', { status: 'sold', publishRate: true, trackerUnitIds: old.trackerUnitIds, trackerOverrides: [] }));
  const added = units(fromEditorDetail(view, stored())).find((u: any) => u.label === '601B');
  assert.equal('trackerUnitIds' in added, false);

  const swapped: any = toEditorDetail(stored());
  units(swapped)[2].trackerUnitIds = ['t601'];
  assert.deepEqual(units(fromEditorDetail(swapped, stored()))[2].trackerUnitIds, ['t603']);
});

test('the copy with pieces taken out is known by its notes, whoever sends it', () => {
  assert.equal(hasNotes(toEditorDetail(stored())), true);
  assert.equal(hasNotes(stored()), false);
  assert.equal(hasNotes(undefined), false);
  assert.equal(hasNotes({ pricing: { capRate: { rows: [{ withheld: { ref: '0.x' } }] } } }), true);
});

test('numbers compare by value and text by its words, as the browser does', async () => {
  const { sameTrackedValue } = await import('../../web/src/admin/unitChecks.js');
  for (const [field, a, b] of [['size', '1,510', '1510'], ['soldPrice', '$610,000', 610000], ['soldPrice', '', '1'], ['tenant', ' A ', 'A'], ['tenant', 'A', 'B'], ['size', 'tbd', '10']] as const) {
    assert.equal(same(field, a, b), sameTrackedValue(field, a, b), `${field} ${a} ${b}`);
  }
});

// ── Restoring ─────────────────────────────────────────────────────────────

test('a restore brings back the wording and photographs, and keeps what the tracker has said since', () => {
  const then = stored();
  const now: any = stored();
  now.tagline = 'Changed';
  now.trackerCounts = { sold: 2 };
  units(now)[0].images = [];
  Object.assign(units(now)[2], { status: 'sold', leasePrice: '', tracker: { ids: ['t603'], values: { status: 'sold', soldPrice: '500000' } }, soldPrice: '500000' });
  units(now).push(unit('604', { trackerUnitIds: ['t604'], tracker: { ids: ['t604'] } }));
  now.floorPlans.buildings.push({ building: 'Building 8', trackerBuildingId: 'b8', unitList: [unit('801', { trackerUnitIds: ['t801'] })] });

  const out: any = restoredDetail(then, now);
  assert.equal(out.tagline, 'Hello');
  assert.deepEqual(units(out)[0].images, ['https://site.test/a.webp']);
  assert.equal(units(out)[2].status, 'sold');
  assert.equal(units(out)[2].soldPrice, '500000');
  assert.deepEqual(units(out).map((u: any) => u.label), ['601', '602', '603', '604']);
  assert.equal(out.floorPlans.buildings[2].building, 'Building 8');
  assert.deepEqual(out.trackerCounts, { sold: 2 });
});

test("a restore keeps the values an editor had set, and does not list a combined unit twice", () => {
  const then: any = stored();
  Object.assign(units(then)[2], { leasePrice: '40', trackerOverrides: ['leasePrice'] });
  const now: any = stored();
  units(now).splice(1, 2, unit('602+603', { trackerUnitIds: ['t602', 't603'] }));
  assert.deepEqual(units(restoredDetail(then, now)).map((u: any) => u.label), ['601', '602+603']);
  assert.equal(units(restoredDetail(then, stored()))[2].leasePrice, '40');
});

test('a restore never offers what a unit was let or sold for', () => {
  // Let for a typed 24 when that version was kept; to let again now, with nothing asked.
  const then: any = stored();
  Object.assign(units(then)[1], { leasePrice: '24', tracker: { ids: ['t602'], values: { status: 'leased', tenant: 'Hello Coffee' } } });
  const now: any = stored();
  const toLet = (values: object) => Object.assign(units(now)[1], { status: 'available', tenant: '', leasePrice: '', tracker: { ids: ['t602'], values: { status: 'available', ...values } } });
  toLet({});
  assert.equal(units(restoredDetail(then, now))[1].status, 'available');
  assert.equal(units(toPublicDetail(restoredDetail(then, now)))[1].leasePrice ?? '', '');

  // The same with the 24 marked as the editor's own, and a new asking rent in the tracker.
  units(then)[1].trackerOverrides = ['leasePrice'];
  toLet({ leasePrice: '36' });
  const asked = units(restoredDetail(then, now))[1];
  assert.equal(asked.leasePrice, '36');
  assert.deepEqual(asked.trackerOverrides, []);

  // Called available by an editor back then, sold in the tracker since: the price stays out,
  // and is not written back by the next push.
  const kept: any = stored();
  Object.assign(units(kept)[2], { trackerOverrides: ['status'] });
  const sold: any = stored();
  Object.assign(units(sold)[2], { status: 'leased', leasePrice: '31', tracker: { ids: ['t603'], values: { status: 'leased', leasePrice: '31' } } });
  const out = units(restoredDetail(kept, sold))[2];
  assert.equal(out.status, 'available');
  assert.equal(out.leasePrice ?? '', '');
  assert.deepEqual(out.trackerOverrides, ['status', 'leasePrice']);
});

test('a price that was public in the version restored comes back with it', () => {
  const now: any = stored();
  delete units(now)[2].trackerUnitIds;
  const then: any = copy(now);
  Object.assign(units(now)[2], { status: 'sold' });
  assert.equal(units(toPublicDetail(restoredDetail(then, now)))[2].leasePrice, '32');
});

/** Just enough of Prisma for one property, its history and its enquiries. */
function restoring(version: any, current: any, leads: string[] = []) {
  const log: any = { versions: [], updates: [], attributions: [] };
  const tx: any = {
    $queryRaw: async () => [],
    $executeRaw: async () => 0,
    property: {
      findUnique: async ({ where }: any) => (where.id ? current : null),
      update: async ({ data }: any) => (log.updates.push(data), { ...current, ...data }),
      create: async ({ data }: any) => (log.updates.push(data), data),
    },
    websiteVersion: { create: async ({ data }: any) => log.versions.push(data) },
    websiteLead: { findMany: async ({ where }: any) => leads.filter((id) => where.id.in.includes(id)).map((id) => ({ id })) },
    websiteLeadUnitAttribution: { createMany: async ({ data }: any) => log.attributions.push(...data) },
  };
  const prisma: any = { websiteVersion: { findUnique: async () => version }, $transaction: (work: any) => work(tx) };
  return { log, service: new RestoreService(prisma, new HistoryService(prisma)) };
}
const EDITOR = { id: 'u1', name: 'Edie', via: 'tracker', manage: false } as any;
const page = (over: object = {}) => ({ id: 'p1', slug: 'spur', name: 'Spur', address: 'A', published: true, trackerProjectId: null, updatedAt: new Date(1), createdAt: new Date(1), detail: {}, ...over });

test('undoing a restored link changes the link back, and not the page', async () => {
  const linked = page({ trackerProjectId: 'proj' });
  const { log, service } = restoring({ entity: 'property', entityKey: 'p1', action: 'link', before: page() }, linked);
  await service.restore('v1', EDITOR);
  assert.deepEqual(log.updates, [{ trackerProjectId: null }]);
  assert.equal(log.versions[0].action, 'link');
});

test('a restore that moves a page says where it was, so the tracker’s enquiries follow', async () => {
  const { service } = restoring({ entity: 'property', entityKey: 'p1', action: 'update', before: page() }, page({ slug: 'spur-plaza' }));
  assert.deepEqual(await service.restore('v1', EDITOR), { entity: 'property', entityKey: 'p1', slug: 'spur', previousSlug: 'spur-plaza' });
  const same = restoring({ entity: 'property', entityKey: 'p1', action: 'update', before: page({ address: 'B' }) }, page());
  assert.equal('previousSlug' in (await same.service.restore('v1', EDITOR)), false);
});

test('a deleted property comes back with the units its enquiries asked about', async () => {
  const enquiries = ['l1', 'l2'].map((leadId) => ({ leadId, propertyId: 'p1', unitLabel: '101', buildingLabel: null, createdAt: '2026-12-26T00:00:00.000Z' }));
  const { log, service } = restoring({ entity: 'property', entityKey: 'p1', action: 'delete', before: { ...page(), enquiries } }, null, ['l1']);
  await service.restore('v1', EDITOR);
  assert.deepEqual(log.attributions.map((a: any) => a.leadId), ['l1'], 'an enquiry deleted since is left out');
  assert.equal('enquiries' in log.updates[0], false);
});

test('what a restore would newly show the public is found; what it already shows is not', () => {
  const shown: any = stored();
  units(shown)[0].publishTenant = true;
  assert.deepEqual(newlyPublic(stored(), shown), ['Building 6, unit 601 (owner)', "Building 6, unit 601 (owner's website)"]);
  assert.deepEqual(newlyPublic(shown, shown), []);
  assert.deepEqual(newlyPublic(shown, stored()), []);
});

test('the list of changes names the fields, one level into a property’s detail', () => {
  const a: any = { name: 'A', updatedAt: 1, detail: { gallery: [1], tagline: 'x' } };
  assert.deepEqual(changedFields(a, { name: 'B', updatedAt: 2, detail: { gallery: [1], tagline: 'y', info: {} } }), ['detail.info', 'detail.tagline', 'name']);
  assert.deepEqual(changedFields(a, { ...a, updatedAt: 9 }), []);
});

// ── Page sections ─────────────────────────────────────────────────────────

test('only the site’s own sections are saved, in the shape their page reads', () => {
  assertKnownSection('hero', { heading: 'Hello', slides: [], somethingNew: 1 });
  assertKnownSection('cap_listings', { items: [] });
  assert.throws(() => assertKnownSection('heroo', {}), /no "heroo" section/);
  assert.throws(() => assertKnownSection('constructor', {}), /no "constructor" section/);
  assert.throws(() => assertKnownSection('hero', { slides: 'text' }), /"slides" in the hero section should be a list/);
});

test('the statuses and tags of 28 December survive an editor’s save, and stay private where they should', () => {
  const page = (over: object) => ({
    floorPlans: { buildings: [{ building: 'Building 1', unitList: [
      unit('101', { status: 'for-sale-with-tenant', tenant: 'Spot', logo: '/media/spot.png', logoDark: true, tags: ['CAP'], use: 'Retail', leasePrice: '69738', salePrice: '1267959' }),
      unit('103', { status: 'under-contract', tenant: 'A Buyer', logo: '/media/m.png', ...over }),
    ] }] },
  });
  const sent = toEditorDetail(page({}));
  const [cap, contract] = sent.floorPlans.buildings[0].unitList;
  assert.deepEqual([cap.tenant, cap.salePrice, cap.leasePrice, cap.logoDark, cap.tags], ['Spot', '1267959', undefined, true, ['CAP']]);
  assert.deepEqual([contract.tenant, contract.withheld.fields], [undefined, { tenant: 'saved' }]);
  assert.deepEqual(fromEditorDetail(sent, page({})), page({}));
  assert.deepEqual(newlyPublic(page({}), page({ publishTenant: true })), ['Building 1, unit 103 (owner)']);
});
