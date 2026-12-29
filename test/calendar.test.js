import test from 'node:test'; import assert from 'node:assert/strict';
import { alarms, ics, googleLink } from '../src/calendar.js';
const v = { gym: 'Siłownia, Żoliborz; "Test"\nBEGIN:VEVENT', address: 'Zygmunta Hübnera 3, 01-756 Warszawa, Poland, a long address that must be folded', start: Date.parse('2026-12-30T13:00:00Z'), quitDay: 4, uid: 'ab' };
test('the entry has the right hour and a reminder one hour before', () => { const t = ics(v, v.start - 9e7); assert.match(t, /DTSTART:20261230T130000Z\r\nDTEND:20261230T140000Z/); assert.match(t, /TRIGGER:-PT60M/); });
test('gym names cannot break the file, and lines stay short', () => {
  const lines = ics(v).split('\r\n'); assert.equal(lines.filter(l => l === 'BEGIN:VEVENT').length, 1); assert.ok(lines.every(l => Buffer.byteLength(l) <= 75));
  assert.ok(ics(v).replace(/\r\n /g, '').includes('LOCATION:Zygmunta Hübnera 3\\, 01-756'));
});
test('the Google link carries the same time', () => assert.equal(new URL(googleLink(v)).searchParams.get('dates'), '20261230T130000Z/20261230T140000Z'));
test('reminders follow the choice, and never point to the past', () => {
  const at = (remind, hours) => alarms({ start: v.start, remind }, v.start - hours * 3_600_000);
  assert.deepEqual(at('both', 48), [60, 1440]); assert.deepEqual(at('both', 5), [60]); assert.deepEqual(at('day', 5), [60]); assert.deepEqual(at('hour', 0.5), [0]); assert.deepEqual(at('nonsense', 48), [60]);
  assert.equal(ics({ ...v, remind: 'both' }, v.start - 2 * 86_400_000).match(/BEGIN:VALARM/g).length, 2);
});
