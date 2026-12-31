// An easier copy of someone's last workout, for the first day back. The cuts are our own rule of thumb, not medical advice.
export const REASONS = {
  away: { load: 0.8, sets: 0.5, maxSets: 3, exercises: 5 }, // busy or on holiday
  sick: { load: 0.6, sets: 0.5, maxSets: 2, exercises: 4 },
};
export const TITLE = 'Easy first day back';
const LB = 0.45359237, num = v => (Number.isFinite(v) && v > 0 ? v : null);

// Hevy stores kilograms. A weight that isn't a tidy number of kilograms but is a tidy number of pounds was typed in pounds.
const tidy = (v, step) => Math.abs(v / step - Math.round(v / step)) < 0.02;
export const unitOf = kg => (!tidy(kg, 0.25) && tidy(kg / LB, 0.5) ? 'lb' : 'kg');
const steps = { kg: v => (v >= 20 ? 2.5 : 1), lb: v => (v >= 20 ? 5 : 1) };
export function lighter(kg, load) {
  const unit = unitOf(kg), was = unit === 'lb' ? kg / LB : kg, target = was * load, step = steps[unit](target);
  const value = Math.max(Math.min(step, was), Math.floor(target / step + 1e-6) * step);
  return { unit, was: Math.round(was * 100) / 100, value, kg: unit === 'lb' ? value * LB : value };
}

export function easier(workouts, why, now = Date.now()) {
  const rule = REASONS[why];
  const base = workouts.filter(w => Date.parse(w.start_time) <= now).sort((a, b) => Date.parse(b.start_time) - Date.parse(a.start_time))
    .find(w => (w.exercises || []).filter(e => e.sets?.some(s => num(s.reps) && num(s.weight_kg))).length >= 2);
  if (!base) return null;
  const exercises = base.exercises.map(e => {
    const work = (e.sets || []).filter(s => s.type !== 'warmup' && (num(s.reps) || num(s.duration_seconds) || num(s.distance_meters)));
    if (!work.length) return null;
    // The usual working set: the heaviest one they did for their most common reps would be too much, so take the middle one.
    const typical = [...work].sort((a, b) => (a.weight_kg || 0) - (b.weight_kg || 0))[Math.floor((work.length - 1) / 2)];
    const count = Math.min(rule.maxSets, Math.max(1, Math.ceil(work.length * rule.sets)));
    // On an assisted machine the number is the help you get, so less weight would be harder. Leave it alone.
    const weight = num(typical.weight_kg) && (/assisted/i.test(e.title) ? { ...lighter(typical.weight_kg, 1), kg: typical.weight_kg } : lighter(typical.weight_kg, rule.load));
    const reps = num(typical.reps), cut = v => (num(v) ? Math.max(1, Math.round(v * rule.load)) : null);
    return { id: e.exercise_template_id, title: e.title, count, reps, weight: weight || null, seconds: cut(typical.duration_seconds), metres: cut(typical.distance_meters) };
  }).filter(Boolean).slice(0, 12);
  // Keep the order, but prefer lifts over stretches when there is more than fits.
  const lifts = exercises.filter(e => e.weight), kept = new Set([...lifts, ...exercises.filter(e => !e.weight)].slice(0, rule.exercises));
  return { why, title: base.title, date: base.start_time, exercises: exercises.filter(e => kept.has(e)) };
}

export const toRoutine = plan => ({
  title: TITLE,
  notes: `Made by Quit Day from “${plan.title}”, with fewer sets and lighter weights. ${plan.why === 'sick' ? 'Only train if you feel well again. ' : ''}Change anything you like.`,
  exercises: plan.exercises.map(e => ({
    exercise_template_id: e.id, superset_id: null, rest_seconds: 90, notes: null,
    sets: Array.from({ length: e.count }, () => ({ type: 'normal', weight_kg: e.weight?.kg ?? null, reps: e.reps, distance_meters: e.metres, duration_seconds: e.seconds, custom_metric: null })),
  })),
});
