import test from 'node:test'; import assert from 'node:assert/strict';
import { easier, lighter, unitOf, toRoutine } from '../src/easier.js';
const LB = 0.45359237, set = (weight_kg, reps, extra = {}) => ({ type: 'normal', weight_kg, reps, ...extra }), now = Date.parse('2026-12-31T12:00:00Z');
const ex = (title, sets) => ({ title, exercise_template_id: title.slice(0, 8), sets });
const w = (exercises, start_time = '2026-12-23T06:00:00Z') => ({ title: 'Day 2', start_time, exercises });
const gym = w([ex('Stretch', [set(null, 30)]), ex('Deadlift', [set(20, 12, { type: 'warmup' }), set(40, 12), set(50, 12), set(60, 8), set(60, 8)]), ex('Row', [set(30, 12), set(30, 12), set(30, 12)]), ex('Pull Up (Assisted)', [set(25, 8), set(25, 8)]), ex('Plank', [set(null, null, { duration_seconds: 60 })]), ex('Press', [set(20, 10)]), ex('Curl', [set(8, 12)])]);

test('makes weights lighter, never heavier or zero', () => {
  assert.equal(lighter(50, 0.8).value, 40); assert.equal(lighter(30, 0.8).value, 22.5); assert.equal(lighter(1, 0.6).value, 1); assert.equal(lighter(0.5, 0.8).value, 0.5);
  for (let kg = 0.5; kg < 200; kg += 0.5) for (const l of [0.6, 0.8]) assert.ok(lighter(kg, l).kg <= kg && lighter(kg, l).kg > 0);
});
test('keeps pounds as pounds', () => { assert.equal(unitOf(25 * LB), 'lb'); assert.equal(unitOf(12.5), 'kg'); const r = lighter(185 * LB, 0.8); assert.equal(r.value, 145); assert.ok(Math.abs(r.kg - 145 * LB) < 1e-9); });
test('halves the sets, skips warm-ups and stretches when lifts fill the plan', () => {
  const p = easier([gym], 'away', now), d = p.exercises[0]; assert.deepEqual(p.exercises.map(e => e.title), ['Deadlift', 'Row', 'Pull Up (Assisted)', 'Press', 'Curl']);
  assert.equal(d.count, 2); assert.equal(d.weight.was, 50); assert.equal(d.weight.value, 40);
});
test('is easier still after being sick', () => { const p = easier([gym], 'sick', now); assert.equal(p.exercises.length, 4); assert.equal(p.exercises[0].weight.value, 30); assert.ok(p.exercises.every(e => e.count <= 2)); assert.match(toRoutine(p).notes, /feel well/); });
test('does not take help away on assisted machines', () => assert.equal(easier([gym], 'away', now).exercises.find(e => /Assisted/.test(e.title)).weight.kg, 25));
test('uses the last workout with weights, not a swim', () => assert.equal(easier([w([ex('Swimming', [set(null, null, { distance_meters: 2000 })])], '2026-12-30T06:00:00Z'), gym], 'away', now).date, gym.start_time));
test('says no when there is nothing to copy', () => assert.equal(easier([], 'away', now), null));
test('sends Hevy one set per planned set', () => { const r = toRoutine(easier([gym], 'away', now)); assert.equal(r.exercises[0].sets.length, 2); assert.equal(r.exercises[0].sets[0].weight_kg, 40); });
