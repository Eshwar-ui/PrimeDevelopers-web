// What each enquiry sends, and to whom. Prisma and SES are faked: nothing is emailed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONFIRMATIONS_PER_ADDRESS_PER_DAY, LeadsService } from '../src/modules/leads/leads.service';
import { EMAIL_STATUSES, enquiryAbout } from '../src/modules/leads/enquiry-about';

const unit = { label: '204', status: 'available', offer: 'For Lease', size: '1296', images: ['https://site.test/media/images/a/b.jpg'] };
const centro = {
  id: 'p1', slug: 'centro-plaza', name: 'Centro Plaza', address: 'Leander, TX', image: null, published: true,
  detail: { floorPlans: { buildings: [{ building: 'Building 2', unitList: [unit, { label: '205', hidden: true }] }] } },
};

function setup({ recent = 1, failFor = '', config = {} as Record<string, string>, property = centro as any } = {}) {
  const sent: any[] = [];
  const lookups: any[] = [];
  const prisma: any = {
    websiteLead: {
      create: async ({ data }: any) => ({ id: 'lead-1', createdAt: new Date(), ...data, unitAttributions: [] }),
      count: async ({ where }: any) => (where.email ? recent : 1),
    },
    property: { findUnique: async (args: any) => (lookups.push(args.where), property) },
    content: { findMany: async () => [{ section: 'contact_page', data: { phone: '+1 555 0100', socials: [{ label: 'WhatsApp', href: 'https://wa.me/15550100' }, { label: 'LinkedIn', href: '#' }] } }] },
  };
  const mail: any = { send: async (m: any) => { sent.push(m); if (m.to === failFor) throw new Error('not verified'); return true; } };
  const values: Record<string, string> = { FRONTEND_URL: 'https://site.test', LEADS_NOTIFY_TO: 'sales@prime.test, head@prime.test', ...config };
  return { service: new LeadsService(prisma, mail, { get: (k: string) => values[k] } as any), sent, lookups };
}
const enquiry = (extra = {}) => ({ name: 'Ada Lovelace', email: 'ada@example.com', phone: '555 0111', message: 'Visit http://bad.example <b>now</b>', source: 'contact', fillMs: 9000, ...extra }) as any;
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const to = (sent: any[], address: string) => sent.filter((m) => m.to === address);

test('an enquiry emails the customer, and every address on the sales list', async () => {
  const { service, sent } = setup();
  await service.create(enquiry({ propertyId: 'p1', unitLabel: '204', buildingLabel: 'Building 2' }));
  await settle();
  assert.equal(sent.length, 3);
  const [customer] = to(sent, 'ada@example.com');
  assert.equal(customer.subject, 'We have your enquiry: Unit 204, Building 2, Centro Plaza');
  assert.equal(customer.replyTo, 'sales@theprimedeveloper.com');
  assert.match(customer.html, /1,296 SF/);
  assert.match(customer.html, /For Lease/);
  assert.match(customer.html, /https:\/\/site\.test\/properties\/centro-plaza\/units\/building-2\/204/);
  assert.match(customer.html, /\/api\/img\/images\/a\/b\.jpg\?width=640&amp;quality=75/);
  assert.match(customer.html, /\+1 555 0100/);
  assert.doesNotMatch(customer.html, /LinkedIn/);
  for (const address of ['sales@prime.test', 'head@prime.test']) {
    const [staff] = to(sent, address);
    assert.equal(staff.replyTo, 'ada@example.com');
    assert.match(staff.html, /555 0111/);
    assert.match(staff.html, /&lt;b&gt;now&lt;\/b&gt;/);
  }
});

test("what was typed into the form never reaches the customer's email", async () => {
  const { service, sent } = setup();
  await service.create(enquiry({ name: 'http://bad.example', propertyId: 'p1', unitLabel: 'WIN CASH bad.example', buildingLabel: 'bad.example', context: { sourcePath: '/bad.example' } }));
  await settle();
  const [customer] = to(sent, 'ada@example.com');
  for (const body of [customer.subject, customer.html, customer.text]) assert.doesNotMatch(body, /bad\.example|WIN CASH/);
  assert.match(customer.subject, /Centro Plaza$/);
});

test('an enquiry from a property page is about that property; a general one is about none', async () => {
  const page = setup();
  await page.service.create(enquiry({ context: { sourcePath: '/properties/centro-plaza' } }));
  await settle();
  assert.deepEqual(page.lookups, [{ slug: 'centro-plaza' }]);
  assert.equal(to(page.sent, 'ada@example.com')[0].subject, 'We have your enquiry: Centro Plaza');

  const general = setup();
  await general.service.create(enquiry());
  await settle();
  assert.equal(general.lookups.length, 0);
  assert.equal(to(general.sent, 'ada@example.com')[0].subject, 'We have your enquiry');
});

test('past the daily limit the customer is not emailed again, but sales still is', async () => {
  const { service, sent } = setup({ recent: CONFIRMATIONS_PER_ADDRESS_PER_DAY + 1 });
  await service.create(enquiry());
  await settle();
  assert.equal(to(sent, 'ada@example.com').length, 0);
  assert.equal(to(sent, 'sales@prime.test').length, 1);
});

test('a refused customer email loses neither the enquiry nor the sales email; spam sends nothing', async () => {
  const refused = setup({ failFor: 'ada@example.com' });
  assert.equal(((await refused.service.create(enquiry())) as any).id, 'lead-1');
  await settle();
  assert.equal(to(refused.sent, 'sales@prime.test').length, 1);

  const spam = setup();
  await spam.service.create(enquiry({ honeypot: 'x' }));
  await settle();
  assert.equal(spam.sent.length, 0);
});

test('hidden units and unpublished properties are not shown to anyone', () => {
  assert.equal(enquiryAbout(centro, { unitLabel: '205' }, 'https://site.test')!.title, 'Centro Plaza');
  assert.equal(enquiryAbout({ ...centro, published: false }, { unitLabel: '204' }, 'https://site.test'), undefined);
});

test("the emails use the website's own status words and colours", async () => {
  const { UNIT_STATUSES } = await import('../../web/src/lib/unitStatus.js' as string);
  assert.deepEqual(EMAIL_STATUSES, Object.fromEntries(UNIT_STATUSES.map((s: any) => [s.value, { label: s.label, color: s.hex }])));
});
