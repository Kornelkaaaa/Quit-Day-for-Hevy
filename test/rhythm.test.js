import test from 'node:test'; import assert from 'node:assert/strict';
import { rhythm } from '../src/rhythm.js';
const START = Date.parse('2026-01-01T10:00:00Z'), DAY = 86_400_000;
const history = gaps => { let t = START; return [t, ...gaps.map(g => (t += g * DAY))].map(x => new Date(x).toISOString()); };
const at = gaps => ({ now: START + gaps.reduce((a, b) => a + b, 0) * DAY + 2 * DAY });
const run = gaps => rhythm(history(gaps), at(gaps));

test('finds the day breaks turn long', () => {
  const r = run([...Array(20).fill(2), 3, 3, 3, 4, 4, 4, 5, 6, 7, 5, 12, 20, 14, 11]);
  assert.equal(r.status, 'found'); assert.equal(r.quitDay, 4); assert.equal(r.reached, 8); assert.equal(r.longBreaks, 4); assert.equal(r.daysSinceLast, 2);
});
test('admits when there is too little history', () => assert.equal(run([2, 3, 12, 15, 2]).status, 'too_little'));
test('does not invent a quitting day for steady people', () => assert.equal(run(Array(40).fill(2)).status, 'steady'));
test('says unclear when long breaks are rare at every point', () => assert.equal(run([...Array(20).fill(2), ...Array(20).fill(9), 12, 12]).status, 'unclear'));
test('handles no workouts and same-day doubles', () => {
  assert.equal(rhythm([]).daysSinceLast, null);
  assert.equal(rhythm(['2026-01-01T08:00:00Z', '2026-01-01T12:00:00Z'], { now: START + DAY }).outings, 1);
});
test('the bars add up to every break', () => { const r = run([...Array(20).fill(1), 4, 10, 30]); assert.equal(r.bars.reduce((s, b) => s + b.count, 0), r.breaks); });

const base = [...Array(20).fill(2), 3, 3, 3, 4, 4, 4, 5, 6, 7, 5, 12, 20, 14, 11];
test('counts comebacks in a row, and rest days never end a run', () => {
  const r = run([...base, 1, 4, 3]); assert.equal(r.quitDay, 4); assert.deepEqual(r.run, { current: 3, best: 26, alive: true });
});
test('passing the limit ends the run, now or in the past', () => {
  const gaps = [...base, 1, 4, 3], end = START + gaps.reduce((a, b) => a + b, 0) * DAY;
  assert.equal(rhythm(history(gaps), { now: end + 4.2 * DAY }).run.alive, true); assert.equal(rhythm(history(gaps), { now: end + 5 * DAY }).run.alive, false);
  assert.equal(run([...gaps, 9]).run.current, 0);
});
