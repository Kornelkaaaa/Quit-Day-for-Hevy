import test from 'node:test'; import assert from 'node:assert/strict';
import { ics, googleLink } from '../src/calendar.js'; import { validEmail } from '../src/email.js';
const v = { gym: 'Siłownia, Żoliborz; "Test"\nBEGIN:VEVENT', address: 'Zygmunta Hübnera 3, 01-756 Warszawa, Poland, a long address that must be folded', start: Date.parse('2026-12-30T13:00:00Z'), quitDay: 4, uid: 'ab' };
test('the entry has the right hour and a reminder one hour before', () => { const t = ics(v); assert.match(t, /DTSTART:20261230T130000Z\r\nDTEND:20261230T140000Z/); assert.match(t, /TRIGGER:-PT1H/); });
test('gym names cannot break the file, and lines stay short', () => {
  const lines = ics(v).split('\r\n'); assert.equal(lines.filter(l => l === 'BEGIN:VEVENT').length, 1); assert.ok(lines.every(l => Buffer.byteLength(l) <= 75));
  assert.ok(ics(v).replace(/\r\n /g, '').includes('LOCATION:Zygmunta Hübnera 3\\, 01-756'));
});
test('the Google link carries the same time', () => assert.equal(new URL(googleLink(v)).searchParams.get('dates'), '20261230T130000Z/20261230T140000Z'));
test('checks email addresses', () => { for (const a of ['a@b.co', 'first.last+gym@mail.example.com']) assert.ok(validEmail(a)); for (const a of ['a', 'a@b', 'a b@c.co', 'a@b.co,c@d.co', '<a@b.co>', null]) assert.ok(!validEmail(a)); });
