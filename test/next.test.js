import test from 'node:test'; import assert from 'node:assert/strict';
import { travels, nextVisit, gymDays, instant, local } from '../src/next.js';
const NY = 'America/New_York', now = Date.parse('2026-12-30T01:00:00Z'); // Tue 29 Dec, 20:00 in Morgantown
const point = (key, h, m = 0) => { const [year, month, day] = key.split('-').map(Number); return { date: { year, month, day }, hour: h, minute: m }; };
const gym = (list, special = [], extra = {}) => ({ timeZone: { id: NY }, businessStatus: 'OPERATIONAL', currentOpeningHours: { periods: list.map(([k, a, b, k2]) => ({ open: point(k, a), close: point(k2 || k, b) })), specialDays: special.map(k => ({ date: point(k, 0).date })) }, ...extra });
const mornings = ['12-10', '12-13', '12-16', '12-19', '12-22', '12-25'].map(d => `2026-${d}T13:00:00Z`); // 8:00 local
const at = (h, d = '2026-12-30') => instant(d, h * 60, NY);

test('suggests the usual time when the gym is open', () => {
  const v = nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 6, 23]])], now });
  assert.equal(v.day, '2026-12-30'); assert.equal(v.at, at(8));
});
test('never suggests a time the gym is shut, or closes within the hour', () => {
  const v = nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 10, 16]])], now });
  assert.equal(v.at, null); assert.equal(v.day, '2026-12-30');
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 6, 8], ['2026-12-31', 6, 17]])], now }).day, '2026-12-30');
});
test('skips closed days and closed gyms', () => {
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-31', 6, 17]])], now }).day, '2026-12-31');
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 6, 23]], [], { businessStatus: 'CLOSED_TEMPORARILY' })], now }), null);
});
test('uses the second gym when the first is shut at the usual time', () => {
  const v = nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 12, 20]]), gym([['2026-12-30', 6, 23]])], now });
  assert.equal(v.order, 1); assert.equal(v.at, at(8));
});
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
test('explains why there is no exact time', () => {
  const noon = Date.parse('2026-12-29T17:00:00Z'), g = [gym([['2026-12-29', 6, 23]])];
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: g, now: noon }).reason, 'passed');
  assert.equal(nextVisit({ starts: mornings, quitDay: 4, gyms: [gym([['2026-12-30', 10, 16]])], now }).reason, 'shut');
  assert.equal(nextVisit({ starts: mornings.slice(0, 2), quitDay: null, gyms: g, now: noon }).reason, 'no_habit');
});
test('claims no usual time for people with gyms in different time zones', () => {
  const here = gym([['2026-12-30', 6, 23]]), warsaw = { ...gym([['2026-12-30', 6, 22]]), timeZone: { id: 'Europe/Warsaw' } };
  assert.equal(travels([here, here]), false); assert.equal(travels([here, warsaw]), true);
  const v = nextVisit({ starts: mornings, quitDay: 4, gyms: [here, warsaw], now });
  assert.equal(v.at, null); assert.equal(v.reason, 'no_habit');
});
