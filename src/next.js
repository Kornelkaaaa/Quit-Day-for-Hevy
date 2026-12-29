// Picks the next visit: a day that fits this person's rhythm, at a time they really train, while the gym is open.
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const VISIT = HOUR; // the gym must stay open for at least an hour after arriving

export function local(ms, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(ms).map(x => [x.type, x.value]));
  return { key: `${p.year}-${p.month}-${p.day}`, minutes: +p.hour * 60 + +p.minute };
}
// Local clock time to an instant, correct across summer-time changes.
export function instant(key, minutes, tz) {
  const wanted = Date.parse(`${key}T00:00:00Z`) + minutes * MIN;
  const offset = t => { const l = local(t, tz); return Date.parse(`${l.key}T00:00:00Z`) + l.minutes * MIN - Math.floor(t / MIN) * MIN; };
  const first = wanted - offset(wanted);
  return wanted - offset(first);
}
const addDays = (key, n) => new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const keyOf = d => `${d.year}-${String(d.month).padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

export function openTimes(hours, tz, now) {
  const today = local(now, tz).key, at = p => instant(keyOf(p.date), (p.hour || 0) * 60 + (p.minute || 0), tz);
  const list = (hours?.periods || []).filter(p => p.open?.date).map(p => [at(p.open), p.close?.date ? at(p.close) : instant(addDays(today, 7), 0, tz)]).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const [a, b] of list) { const last = merged.at(-1); if (last && a - last[1] <= 2 * MIN) last[1] = Math.max(last[1], b); else merged.push([a, b]); }
  return merged;
}

// The clock times this person starts most often, best first. Needs three sessions to count as a habit.
function habits(starts, tz) {
  const count = new Map();
  for (const s of starts) { const m = Math.round(local(s, tz).minutes / 30) * 30 % 1440; count.set(m, (count.get(m) || 0) + 1); }
  return [...count].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).map(([m]) => m);
}
const median = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];

export function gymDays(place, now) {
  const tz = place.timeZone?.id;
  if (!tz || !place.currentOpeningHours) return null;
  const open = openTimes(place.currentOpeningHours, tz, now), today = local(now, tz).key;
  const special = new Set((place.currentOpeningHours.specialDays || []).filter(s => s.date).map(s => keyOf(s.date)));
  return { tz, days: Array.from({ length: 7 }, (_, i) => {
    const key = addDays(today, i), from = instant(key, 0, tz), to = instant(addDays(key, 1), 0, tz);
    return { key, special: special.has(key), open: open.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b - a > MIN), allDay: open.some(([a, b]) => a <= from && b >= to - 2 * MIN), spans: open };
  }) };
}

// Hevy doesn't say where a workout happened. Someone with gyms in different time zones has no single "usual time".
export const travels = (gyms, now = Date.now()) => new Set(gyms.map(g => g.timeZone?.id).filter(Boolean).map(tz => (instant(local(now, tz).key, 0, tz) - Date.parse(`${local(now, tz).key}T00:00:00Z`)))).size > 1;

export function nextVisit({ starts, quitDay = null, gyms, traveller = travels(gyms), now = Date.now() }) {
  const times = starts.map(s => Date.parse(s)).filter(t => t <= now).sort((a, b) => a - b);
  if (!times.length) return null;
  const last = times.at(-1), gaps = times.slice(1).map((t, i) => Math.round((t - times[i]) / DAY)).filter(g => g > 0);
  const rhythm = Math.min(gaps.length ? median(gaps) : 2, quitDay || Infinity);
  let best = null;
  gyms.forEach((place, order) => {
    if (place.businessStatus && place.businessStatus !== 'OPERATIONAL') return;
    const week = gymDays(place, now); if (!week) return;
    const targetKey = addDays(local(last, week.tz).key, rhythm), usual = traveller ? [] : habits(times, week.tz);
    for (const d of week.days) {
      if (d.key < targetKey) continue;
      const fits = t => t > now && d.spans.some(([a, b]) => t >= a && t + VISIT <= b);
      const m = usual.slice(0, 3).find(x => fits(instant(d.key, x, week.tz)));
      const window = d.open.find(([a, b]) => b - Math.max(a, now) >= VISIT);
      if (m == null && !window) continue;
      const at = m == null ? null : instant(d.key, m, week.tz);
      // Soonest day first, then a time they really use, then the order they saved their gyms in.
      const rank = `${d.key} ${at == null ? 1 : 0} ${order}`;
      const reason = at != null ? 'usual' : !usual.length ? 'no_habit' : usual.slice(0, 3).every(x => instant(d.key, x, week.tz) <= now) ? 'passed' : 'shut';
      if (!best || rank < best.rank) best = { rank, order, day: d.key, at, reason, tz: week.tz };
      break;
    }
  });
  if (!best) return null;
  const { rank, ...visit } = best;
  return { ...visit, tooLate: Boolean(quitDay && instant(visit.day, 0, visit.tz) > last + (quitDay + 1) * DAY) };
}
