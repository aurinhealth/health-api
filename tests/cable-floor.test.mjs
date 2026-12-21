// Petr 2026-12-21: his cable stack starts at 10 kg, yet Cable Fly and Leaning
// Cable Lateral Raise were planned at 7.5 kg. No cable exercise goes below the
// lightest weight he ever logged on a cable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateStartingLoad } from '../src/strength-intelligence.js';

const row = (exercise, kg, date = '2026-12-10', planned = null) => ({ exercise, actual_kg: kg, planned_kg: planned, actual_reps: 12, rpe: 8, completed: 1, type: 'WORK', workout_date: date });
// 7.5 kg planned on the cable, 10 kg logged: the stack starts at 10 kg.
const history = [row('Rope Triceps Pushdown', 10, '2026-12-10', 7.5), row('Rope Triceps Pushdown', 15, '2026-12-14'), row('Face Pull', 20)];

test('a cable exercise never done is planned at least at the lightest cable weight logged', () => {
  for (const exercise of ['Cable Fly', 'Leaning Cable Lateral Raise']) {
    const out = estimateStartingLoad({ exercise, history, fallbackKg: 5, today: '2026-12-21' });
    assert.ok(out.kg >= 10, `${exercise}: ${out.kg} kg`);
  }
});

test('the lightest weight alone is no stack start', () => {
  const out = estimateStartingLoad({ exercise: 'Leaning Cable Lateral Raise', history: [row('Face Pull', 20)], fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('without any cable history the catalogue start stays as it was', () => {
  const out = estimateStartingLoad({ exercise: 'Leaning Cable Lateral Raise', history: [], fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('other equipment keeps its own loads', () => {
  const out = estimateStartingLoad({ exercise: 'Dumbbell Lateral Raise', history, fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('the estimate carries the cable floor for the deload week', () => {
  const out = estimateStartingLoad({ exercise: 'Rope Triceps Pushdown', history, fallbackKg: 10, today: '2026-12-21' });
  assert.equal(out.floorKg, 10);
});

test('a heavy cable set logged above its plan is no stack start', () => {
  const out = estimateStartingLoad({ exercise: 'Leaning Cable Lateral Raise', history: [row('Face Pull', 25, '2026-12-10', 20)], fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('the stack start is read from the stack, before a pulley ratio rescales it', () => {
  const scaled = { ...row('Rope Triceps Pushdown', 5, '2026-12-10', 3.75), cable_raw: { actual_kg: 10, planned_kg: 7.5 } };
  const out = estimateStartingLoad({ exercise: 'Cable Fly', history: [scaled], fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.floorKg, 10);
});

test('a drop set never goes under the cable stack start', async () => {
  const { configureStrengthCoaching } = await import('../src/strength-timing.js');
  const { EXERCISES } = await import('../src/strength-generator.js');
  const work = n => ['WORK', 'Cable Fly', String(n), '10', '12', '', '', '', 'FALSE', '', '', 'FALSE', '', ''];
  const drops = floors => configureStrengthCoaching([work(1), work(2)], EXERCISES, { goal: 'muscle', floors }).filter(r => r[0] === 'DROP').map(r => r[3]);
  assert.ok(drops(new Map()).length > 0, 'without a floor the drop set stays');
  assert.deepEqual(drops(new Map([['Cable Fly', 10]])), []);
});

test('an exercise swapped in or added by hand keeps the cable stack start', async () => {
  const { gymLoadEstimate, catalogueStartLoad } = await import('../src/gym-catalog.js');
  const est = gymLoadEstimate('Cable Fly', history, '2026-12-21') || catalogueStartLoad('Cable Fly', {}, history);
  assert.ok(est.kg >= 10, `Cable Fly: ${est.kg} kg`);
  const fresh = catalogueStartLoad('Leaning Cable Lateral Raise', {}, history);
  assert.ok(fresh.kg >= 10, `catalogue start: ${fresh.kg} kg`);
});
