// Finds the day a person's breaks usually turn long. Plain counting: no AI, no averages across people.
export const LONG = 10;        // a break of 10+ days counts as disappearing
const MIN_BREAKS = 20;         // below this we do not name a day
const MIN_REACHED = 5;         // a day needs at least this many breaks behind it
const TIPPING = 0.45;          // "close to a coin flip"

const DAY = 86_400_000;

// Breaks are elapsed time rounded to days, not calendar days: Hevy gives times in UTC, and people travel.
// How many times in a row this person came back within their limit. Rest days never end a run; passing the limit does.
function comebacks(breaks, limit, daysOff) {
  let current = 0, best = 0;
  for (const b of breaks) { current = b <= limit ? current + 1 : 0; best = Math.max(best, current); }
  return { current, best, alive: Math.round(daysOff) <= limit }; // the same rounding as the breaks themselves
}

export function rhythm(startTimes, { now = Date.now() } = {}) {
  const times = startTimes.map(t => Date.parse(t)).filter(t => t <= now).sort((a, b) => a - b);
  // Sessions within half a day of each other are one outing.
  const outings = times.filter((t, i) => i === 0 || t - times[i - 1] >= DAY / 2);
  const breaks = outings.slice(1).map((t, i) => Math.max(1, Math.round((t - outings[i]) / DAY)));
  const reached = d => breaks.filter(b => b >= d).length;
  const long = breaks.filter(b => b >= LONG).length;
  const today = times.length ? Math.floor((now - times.at(-1)) / DAY) : null;
  const bars = Array.from({ length: LONG }, (_, i) => ({ day: i + 1, count: i + 1 === LONG ? long : breaks.filter(b => b === i + 1).length }));
  const base = { outings: outings.length, breaks: breaks.length, longBreaks: long, last: times.length ? new Date(times.at(-1)).toISOString() : null, longest: breaks.length ? Math.max(...breaks) : 0, daysSinceLast: today, bars };
  if (breaks.length < MIN_BREAKS) return { ...base, status: 'too_little' };
  if (long < 2) return { ...base, status: 'steady' };
  for (let d = 2; d < LONG; d++) {
    const n = reached(d);
    if (n < MIN_REACHED) break;
    if (long / n >= TIPPING) return { ...base, status: 'found', quitDay: d - 1, reached: n, run: comebacks(breaks, d - 1, (now - times.at(-1)) / DAY) };
  }
  return { ...base, status: 'unclear' };
}
