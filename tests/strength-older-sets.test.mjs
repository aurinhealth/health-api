import test from 'node:test';
import assert from 'node:assert/strict';
import { createD1 } from './helpers/d1.mjs';
import { scopedDb } from '../src/tenancy.js';
import { importStrengthHistory, lastSessionsBefore } from '../src/strength-history.js';
import { EXERCISES, generateStrengthPlan } from '../src/strength-generator.js';

// Petr 2026-12-11: Pivot leg press planned at 115 kg (the catalogue's guess)
// after 230 × 8 seven weeks earlier, outside the newest 500 sets.

test('lastSessionsBefore keeps the last three sessions of each exercise before a date', async () => {
  const db = scopedDb(createD1(), 1);
  const set = (exercise, kg) => ({ type: 'WORK', exercise, actualKg: kg, actualReps: 8, completed: true });
  for (const [date, kg] of [['2026-09-17', 185], ['2026-10-04', 210], ['2026-10-16', 230], ['2026-10-24', 230], ['2026-11-20', 240]]) {
    await importStrengthHistory(db, { date, sets: [set('Pivot leg press', kg), set('Pivot leg press', kg)] });
  }
  await importStrengthHistory(db, { date: '2026-10-20', sets: [set('Lat pulldown', 50)] });
  const rows = await lastSessionsBefore(db, '2026-11-20');
  assert.deepEqual([...new Set(rows.filter(r => r.exercise === 'Pivot leg press').map(r => r.workout_date))], ['2026-10-24', '2026-10-16', '2026-10-04']);
  assert.equal(rows.filter(r => r.exercise === 'Lat pulldown').length, 1);
  assert.equal((await lastSessionsBefore(scopedDb(createD1(), 2), '2026-11-20')).length, 0);
});

test('a plan starts from older sessions of an exercise, not from the catalogue', () => {
  const date = '2026-12-11', twice = name => (EXERCISES[name].baseKg || 0) * 2;
  const olderSets = Object.keys(EXERCISES).filter(name => EXERCISES[name].baseKg > 0).flatMap(exercise =>
    [1, 2, 3].map(set_no => ({ workout_date: '2026-10-24', exercise, set_no, actual_kg: twice(exercise), actual_reps: 8, completed: 1, type: 'WORK' })));
  const context = olderSets => ({ date, strength: { recentCompletedSets: [], olderSets }, cycling: { recentActivities: [], plannedWorkouts: [] }, trainingSetup: { experience: 'regular' } });
  const kg = plan => plan.rows.filter(r => r[0] === 'WORK' && EXERCISES[r[1]]?.baseKg > 0 && r[3]).map(r => [r[1], Number(String(r[3]).replace(',', '.'))]);
  const withOlder = kg(generateStrengthPlan(context(olderSets), { durationMinutes: 60 }));
  assert.ok(withOlder.length > 0);
  for (const [name, value] of withOlder) assert.ok(value >= twice(name) * 0.7, `${name} ${value}`);
  for (const [name, value] of kg(generateStrengthPlan(context([]), { durationMinutes: 60 }))) assert.ok(value <= EXERCISES[name].baseKg, `${name} ${value}`);
});
