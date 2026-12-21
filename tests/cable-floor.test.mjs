// Petr 2026-12-21: his cable stack starts at 10 kg, yet Cable fly and Leaning
// Cable Lateral Raise were planned at 7.5 kg. No cable exercise goes below the
// lightest weight he ever logged on a cable.
import test from 'node:test';
import assert from 'node:assert/strict';
import { estimateStartingLoad } from '../src/strength-intelligence.js';

const row = (exercise, kg, date = '2026-12-10', planned = null) => ({ exercise, actual_kg: kg, planned_kg: planned, actual_reps: 12, rpe: 8, completed: 1, type: 'WORK', workout_date: date });
// 7.5 kg planned on the cable, 10 kg logged: the stack starts at 10 kg.
const history = [row('Cable triceps extension', 10, '2026-12-10', 7.5), row('Cable triceps extension', 15, '2026-12-14'), row('Face pull', 20)];

test('a cable exercise never done is planned at least at the lightest cable weight logged', () => {
  for (const exercise of ['Cable fly', 'Leaning Cable Lateral Raise']) {
    const out = estimateStartingLoad({ exercise, history, fallbackKg: 5, today: '2026-12-21' });
    assert.ok(out.kg >= 10, `${exercise}: ${out.kg} kg`);
  }
});

test('the lightest weight alone is no stack start', () => {
  const out = estimateStartingLoad({ exercise: 'Leaning Cable Lateral Raise', history: [row('Face pull', 20)], fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('without any cable history the catalogue start stays as it was', () => {
  const out = estimateStartingLoad({ exercise: 'Leaning Cable Lateral Raise', history: [], fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('other equipment keeps its own loads', () => {
  const out = estimateStartingLoad({ exercise: 'DB lateral raise', history, fallbackKg: 5, today: '2026-12-21' });
  assert.equal(out.kg, 5);
});

test('the estimate carries the cable floor for the deload week', () => {
  const out = estimateStartingLoad({ exercise: 'Cable triceps extension', history, fallbackKg: 10, today: '2026-12-21' });
  assert.equal(out.floorKg, 10);
});
