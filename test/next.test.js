import test from 'node:test'; import assert from 'node:assert/strict';
import { nextVisit, gymDays, instant, local } from '../src/next.js';
const NY = 'America/New_York', now = Date.parse('2026-12-30T01:00:00Z'); // Tue 29 Dec, 20:00 in Morgantown
const point = (key, h, m = 0) => { const [year, month, day] = key.split('-').map(Number); return { date: { year, month, day }, hour: h, minute: m }; };
const gym = (list, special = [], extra = {}) => ({ timeZone: { id: NY }, businessStatus: 'OPERATIONAL', currentOpeningHours: { periods: list.map(([k, a, b, k2]) => ({ open: point(k, a), close: point(k2 || k, b) })), specialDays: special.map(k => ({ date: point(k, 0).date })) }, ...extra });
const mornings = ['12-10', '12-13', '12-16', '12-19', '12-22', '12-25'].map(d => `2026-${d}T13:00:00Z`); // 8:00 local

test('suggests a day the gym is open, and never a time', () => {
  const v = nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 6, 23]])], now });
  assert.equal(v.day, '2026-12-30'); assert.ok(!('at' in v));
});
test('skips closed days and closed gyms', () => {
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-31', 6, 17]])], now }).day, '2026-12-31');
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 6, 23]], [], { businessStatus: 'CLOSED_TEMPORARILY' })], now }), null);
});
test('skips today when the gym shuts within the hour', () => {
  const late = Date.parse('2026-12-31T21:30:00Z'); // 16:30 local, closing at 17:00
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-31', 6, 17], ['2027-01-01', 10, 22]])], now: late }).day, '2027-01-01');
});
test('prefers the gym that is open sooner', () => assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-31', 6, 17]]), gym([['2026-12-30', 6, 23]])], now }).order, 1));
test('waits for the usual rhythm after a workout today', () => {
  const v = nextVisit({ starts: [...mornings, '2026-12-29T13:00:00Z'], quitDay: 4, gyms: [gym(['30', '31'].map(d => [`2026-12-${d}`, 6, 23]).concat([['2027-01-01', 6, 23]]))], now });
  assert.equal(v.day, '2027-01-01');
});
test('understands 24-hour gyms with holiday hours', () => {
  const place = { timeZone: { id: NY }, currentOpeningHours: { periods: [{ open: point('2026-12-29', 0), close: point('2026-12-31', 17) }, { open: point('2027-01-01', 6), close: point('2027-01-04', 0) }], specialDays: [{ date: point('2026-12-31', 0).date }] } };
  const { days } = gymDays(place, now);
  assert.equal(days[1].allDay, true); assert.equal(days[2].allDay, false); assert.equal(days[2].special, true); assert.equal(local(days[2].open[0][1], NY).minutes, 17 * 60);
});
test('local times survive the summer-time change', () => assert.equal(local(instant('2027-03-14', 480, NY), NY).minutes, 480));
