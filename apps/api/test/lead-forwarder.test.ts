// Leads on their way to Prime Tracker (lead-forwarder.ts). The lead is already
// saved when this runs, so what matters is that it arrives exactly as the form
// said it, that a tracker which is down only delays it, and that nothing is sent
// unsigned or to a plain-http address.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import 'reflect-metadata';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { LeadForwarder, forwardTarget } from '../src/modules/leads/lead-forwarder';
import { LeadsService } from '../src/modules/leads/leads.service';
import { verify } from '../src/modules/tracker-sync/tracker-signature';

const SECRET = 's'.repeat(64);
const LEANDER = { slug: 'pow-leander', name: 'POW Leander' };

const lead = (id: string, over: Record<string, unknown> = {}) => ({
  id, name: 'Asha Rao', email: 'asha@example.net', phone: null, message: 'Hello', status: 'new', source: 'contact',
  context: null, createdAt: new Date('2026-12-20T15:00:00Z'), spam: false, spamReason: null, trackerSentAt: null as Date | null,
  unitAttributions: [] as unknown[], ...over,
});

/** A stand-in tracker, a stand-in table, and the real forwarder between them. */
async function rig(leads: ReturnType<typeof lead>[], answer: (id: string) => number = () => 200) {
  const got: any[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c) => chunks.push(c)).on('end', () => {
      const raw = Buffer.concat(chunks);
      const body = JSON.parse(raw.toString());
      const failure = verify(SECRET, req.headers['x-prime-timestamp'] as string, req.headers['x-prime-signature'] as string, req.url!, raw);
      got.push({ ...body, failure, path: req.url });
      res.statusCode = answer(body.externalId);
      res.end('{}');
    });
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const prisma: any = {
    websiteLead: {
      findMany: async ({ where, take }: any) => {
        const { id, ...rest } = where;
        assert.deepEqual(rest, { spam: false, trackerSentAt: null });
        return leads.filter((l) => !l.spam && !l.trackerSentAt && !id.notIn.includes(l.id)).slice(0, take);
      },
      updateMany: async ({ where, data }: any) => leads.filter((l) => l.id === where.id).forEach((l) => Object.assign(l, data)),
    },
    property: {
      findFirst: async ({ where }: any) =>
        where.OR.some((o: any) => o.slug === LEANDER.slug || o.name === LEANDER.name) ? LEANDER : null,
    },
  };
  const env: Record<string, string> = { TRACKER_API_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, TRACKER_SYNC_SECRET: SECRET };
  const forwarder = new LeadForwarder(prisma, { get: (k: string) => env[k] } as any);
  (forwarder as any).logger = { error() {}, warn() {}, log() {} };
  return { got, forwarder, close: () => new Promise((done) => server.close(done)) };
}

test('sends a unit enquiry signed, with its property, unit and own date, and marks it sent', async () => {
  const leads = [
    lead('a', {
      context: { sourcePath: '/properties/pow-leander?unit=510', company: 'Rao Foods' },
      unitAttributions: [{ unitLabel: '510', buildingLabel: 'Building 5', property: LEANDER }],
    }),
  ];
  const { got, forwarder, close } = await rig(leads);
  try {
    assert.equal(await forwarder.sendWaiting(), 1);
    assert.deepEqual(got, [{
      externalId: 'a', form: 'contact', name: 'Asha Rao', email: 'asha@example.net', message: 'Hello',
      propertySlug: 'pow-leander', propertyName: 'POW Leander', unitLabel: '510', buildingLabel: 'Building 5',
      details: { company: 'Rao Foods' }, submittedAt: '2026-12-20T15:00:00.000Z', failure: null, path: '/api/website-inquiries/intake',
    }]);
    assert.ok(leads[0].trackerSentAt);
    assert.equal(await forwarder.sendWaiting(), 0, 'a sent lead is not sent again');
  } finally {
    await close();
  }
});

test('finds the property from a brochure request, a chosen property or the page they came from', async () => {
  const leads = [
    lead('brochure', { message: 'Brochure requested for POW Leander.' }),
    lead('franchise', { source: 'franchise', context: { desiredProperty: 'POW Leander' } }),
    lead('page', { context: { sourcePath: '/properties/pow-leander/info' } }),
    lead('none', { source: 'collab', context: { desiredProperty: 'No preference' } }),
  ];
  const { got, forwarder, close } = await rig(leads);
  try {
    await forwarder.sendWaiting();
    assert.deepEqual(got.map((g) => [g.externalId, g.form, g.propertySlug, g.details]), [
      ['brochure', 'brochure', 'pow-leander', undefined],
      ['franchise', 'franchise', 'pow-leander', undefined],
      ['page', 'contact', 'pow-leander', undefined],
      ['none', 'collab', undefined, { desiredProperty: 'No preference' }],
    ]);
    assert.equal(got[0].message, undefined, 'the brochure line is the form, not a message');
  } finally {
    await close();
  }
});

test('a tracker that is down keeps every lead waiting, and one bad lead does not hold up the rest', async () => {
  const leads = [lead('a'), lead('b'), lead('spam', { spam: true })];
  let status = 503;
  const { got, forwarder, close } = await rig(leads, (id) => (status === 200 && id === 'a' ? 400 : status));
  try {
    assert.equal(await forwarder.sendWaiting(), 0);
    assert.equal(got.length, 1, 'stops at the first failure when the tracker itself is the problem');
    status = 200;
    assert.equal(await forwarder.sendWaiting(), 1);
    assert.deepEqual(leads.map((l) => Boolean(l.trackerSentAt)), [false, true, false]);
  } finally {
    await close();
  }
});

test('a full batch of refused leads does not stand in front of newer ones', async () => {
  const leads = [...Array.from({ length: 60 }, (_, i) => lead(`bad${i}`)), ...Array.from({ length: 60 }, (_, i) => lead(`ok${i}`))];
  const { got, forwarder, close } = await rig(leads, (id) => (id.startsWith('bad') ? 400 : 200));
  try {
    assert.equal(await forwarder.sendWaiting(), 60);
    assert.equal(got.length, 120, 'each lead is tried once a run');
    assert.ok(leads.every((l) => Boolean(l.trackerSentAt) === l.id.startsWith('ok')));
  } finally {
    await close();
  }
});

test('a lead saved while a run is going is sent by it, not left for the timer', async () => {
  const leads = [lead('a')];
  const { got, forwarder, close } = await rig(leads);
  try {
    const first = forwarder.sendWaiting();
    leads.push(lead('b'));
    await Promise.all([first, forwarder.sendWaiting()]);
    assert.deepEqual(got.map((g) => g.externalId).sort(), ['a', 'b']);
  } finally {
    await close();
  }
});

test('goes nowhere without a strong secret and a safe address', () => {
  assert.equal(forwardTarget('http://127.0.0.1:3001', SECRET)?.url, 'http://127.0.0.1:3001/api/website-inquiries/intake');
  assert.equal(forwardTarget('https://app.example.com', SECRET)?.url, 'https://app.example.com/api/website-inquiries/intake');
  for (const [origin, secret] of [['http://app.example.com', SECRET], ['http://127.0.0.1.example.com', SECRET], ['nonsense', SECRET], ['http://127.0.0.1:3001', 'short'], [undefined, SECRET]]) {
    assert.equal(forwardTarget(origin, secret), null, String(origin));
  }
});

test('the visitor’s answer does not wait for the tracker, and never shows our bookkeeping', async () => {
  let release = () => {};
  const forwarder: any = { sendWaiting: () => new Promise<void>((done) => (release = done)) };
  const prisma: any = { websiteLead: { create: async ({ data }: any) => lead('x', data) } };
  const service = new LeadsService(prisma, { send: async () => true } as any, { get: () => undefined } as any, forwarder);
  const answer = await service.create({ name: 'A', email: 'a@example.net' } as any);
  assert.equal(answer.id, 'x');
  assert.equal('trackerSentAt' in answer, false);
  release();
});
