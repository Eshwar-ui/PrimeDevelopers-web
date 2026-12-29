import { test } from 'node:test';
import assert from 'node:assert/strict';
import { enquiryEmail, firstName } from '../src/modules/leads/enquiry-email';

const base = { siteUrl: 'https://example.com/', contact: { phone: '+1 (469) 353-0643', email: 'sales@example.com' } };

test('the unit asked about is in the subject, the card, the button and the text version', () => {
  const mail = enquiryEmail({ ...base, name: 'Asha Rao', about: { title: 'Unit 101', place: 'Building 1, Centro Plaza', path: '/properties/centro-plaza/units/building-1/101' } });
  assert.equal(mail.subject, 'We have your enquiry: Unit 101, Building 1, Centro Plaza');
  for (const body of [mail.html, mail.text]) {
    assert.match(body, /Thanks, Asha\./);
    assert.ok(body.includes('https://example.com/properties/centro-plaza/units/building-1/101'));
  }
  assert.match(mail.html, /href="tel:\+14693530643"/);
});

test('a general enquiry points at the properties page', () => {
  const mail = enquiryEmail({ ...base, name: 'Asha' });
  assert.equal(mail.subject, 'We have your enquiry');
  assert.ok(mail.html.includes('https://example.com/properties"'));
});

test('a name used to carry a link or markup is left out', () => {
  assert.equal(firstName('José María'), 'José');
  for (const name of ['www.win-cash.example', '<b>Hi</b>', 'https://x.example', '']) {
    assert.equal(firstName(name), '');
    assert.match(enquiryEmail({ ...base, name }).html, /Thank you\./);
  }
});

test('text from the CMS cannot break out of the markup', () => {
  const { html } = enquiryEmail({ ...base, name: 'Asha', about: { title: '"><script>x</script>', path: '/p' } });
  assert.ok(!html.includes('<script>'));
});
