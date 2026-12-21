// Audit pestrosti tréninků 2026-11-30: bugs 14a–c, 19, 22–27.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { warmupFor, stretchingFor } from '../src/stretching.js';
import { recoveryRoutine } from '../src/recovery-plan.js';
import { recoveryToday } from '../src/recovery-today.js';
import { warmupRows, EXERCISES } from '../src/strength-generator.js';
import { withLang } from '../src/lang.js';
import { planValues } from '../src/gym-plan-store.js';
import { prepareGymSwap } from '../src/coach-gym-adjustment.js';
import { searchWorkoutLibrary } from '../src/workout-library.js';

const muscleOf = name => name;
const ids = r => r.items.map(i => i.id);
const push = [...Array(4).fill(['WORK', 'chest']), ...Array(3).fill(['WORK', 'shoulders']), ...Array(3).fill(['WORK', 'triceps'])];
const CYCLING = ['open_book', 'hip_flexor_rock', 'worlds_greatest', 'band_face_pull', 'band_external_rotation', 'hip_flexor', 'hamstring', 'figure_four', 'chest', 'cat'];

test('14a: the main sport gets the third place only when the top two have none of its moves, and its moves take turns', () => {
  const month = Array.from({ length: 30 }, (_, i) => '2026-11-' + String(i + 1).padStart(2, '0'));
  // Before: the hip flexor stretch came third after 25 of 30 push days.
  const hipFlexor = month.filter(date => ids(stretchingFor(push, muscleOf, { count: 3, date, sport: 'cycling' }))[2] === 'hip_flexor').length;
  assert.ok(hipFlexor <= 5, 'hip flexor third: ' + hipFlexor);
  const warmups = month.map(date => ids(warmupFor(push, muscleOf, { count: 3, date, sport: 'cycling' })));
  assert.ok(warmups.every(w => w.slice(0, 3).filter(id => CYCLING.includes(id)).length <= 1), 'one sport move at most');
  assert.ok(new Set(warmups.flatMap(w => w.slice(0, 3)).filter(id => CYCLING.includes(id))).size >= 3);
  assert.deepEqual(ids(warmupFor(push, muscleOf, { count: 3, date: month[0], sport: 'cycling' })), warmups[0]);
});

test('27: a one-sided exercise stored as L and P rows counts once', () => {
  const rows = [['WORK', 'chest'], ['WORK', 'chest'], ['WORK', 'chest'], ...['L', 'P', 'L', 'P'].map(side => ['WORK', 'quads', '', '', '', '', '', '', '', '', '', '', '', side])];
  const single = [['WORK', 'chest'], ['WORK', 'chest'], ['WORK', 'chest'], ['WORK', 'quads'], ['WORK', 'quads']];
  assert.deepEqual(ids(stretchingFor(rows, muscleOf, { count: 2 })), ids(stretchingFor(single, muscleOf, { count: 2 })));
  assert.equal(ids(stretchingFor(rows, muscleOf, { count: 2 }))[0], 'chest');
});

test('14b, 25, 26: names of exercises and workouts do not make a sore muscle; a swim and a leg day get their own stretches', () => {
  assert.equal(recoveryRoutine({ sport: 'gym', focus: 'Standing Calf Raise, Lat Pulldown, Barbell Back Squat' }).items.some(i => i.gentle), false);
  assert.equal(recoveryRoutine({ sport: 'gym', focus: 'Barbell deadlift, Hip Thrust Machine, Forward Lunge' }).items[0].key, 'hip_flexor');
  assert.equal(recoveryRoutine({ sport: 'gym', focus: 'Hanging Leg Raise, Lat Pulldown, Barbell Bench Press' }).items[0].key, 'chest');
  const swim = recoveryRoutine({ sport: 'swim', focus: 'Backstroke 1500' }).items;
  assert.deepEqual(swim.slice(0, 2).map(i => i.key), ['lats', 'shoulder']);
  assert.ok(!swim.some(i => i.gentle));
  assert.ok(recoveryRoutine({ sport: 'run', note: 'Bolí mě lýtko' }).items[0].gentle);
  const today = recoveryToday({ today: [{ sport: 'swim', status: 'done', minutes: 45, title: 'Backstroke' }], date: '2026-11-30' });
  assert.match(today.text, /plavání/);
  assert.equal(today.items[0].routine.items[0].key, 'lats');
});

test('14c: the hill sprints claim no injury risk', () => {
  for (const file of ['src/running-workouts.js', 'src/workout-i18n.js']) assert.doesNotMatch(readFileSync(file, 'utf8'), /nízkým rizikem zranění|low injury risk/);
});

test('23, 24: a bodyweight pull-up warms up without added weight; English warm-ups use a decimal point', () => {
  const none = warmupRows('Neutral-Grip Pull-Up', 0);
  assert.deepEqual(none.map(r => r[3]), ['0']);
  assert.equal(warmupRows('Wide-Grip Pull-Up', 5)[0][3], '0');
  assert.deepEqual(warmupRows('Neutral-Grip Pull-Up', 20).map(r => Number(String(r[3]).replace(',', '.'))), [7.5, 12.5, 15]);
  const en = withLang('en', () => warmupRows('Lat Pulldown', 47.5));
  assert.ok(en.every(r => !String(r[3]).includes(',')), en.map(r => r[3]).join());
  const cs = withLang('cs', () => warmupRows('Lat Pulldown', 47.5));
  assert.ok(cs.some(r => String(r[3]).includes(',')), cs.map(r => r[3]).join());
});

test('19: a swap keeps the drop sets after their sets, as much lighter', () => {
  const date = '2026-11-30';
  const work = n => ['WORK', 'Rope Triceps Pushdown', String(n), '30', '8–12', '', '', '', 'FALSE', '', '', 'FALSE', '', '', 'M'];
  const drop = n => ['DROP', 'Rope Triceps Pushdown', String(n), '22.5', 'max', '', '', '', 'FALSE', 'dropset', '', 'FALSE', '', '', 'D'];
  const values = planValues({ date, rows: [work(1), work(2), work(3), drop(3)] });
  const history = [1, 2, 3].map(n => ({ workout_date: '2026-11-20', plan_row: 10 + n, type: 'WORK', exercise: 'Overhead Cable Triceps Extension', set_no: n, actual_kg: 25, actual_reps: 12, rpe: 8, completed: 1 }));
  const action = prepareGymSwap({ values, history }, 'Rope Triceps Pushdown', 'Overhead Cable Triceps Extension', 'r');
  const types = action.replacementRows.map(r => r[0]);
  assert.deepEqual(types.filter(t => t !== 'WARMUP'), ['WORK', 'WORK', 'WORK', 'DROP']);
  const rows = action.replacementRows, last = rows.at(-1);
  assert.equal(last[2], '3');
  assert.equal(last[4], 'max');
  assert.ok(Number(last[3]) < Number(rows.at(-2)[3]), rows.at(-2)[3] + ' > ' + last[3]);
});

test('22: the endurance memory counts only the 14 days before the workout day', async () => {
  const calls = [];
  const db = { userId: 1, prepare: sql => ({ bind: (...args) => { calls.push({ sql, args }); return { all: async () => ({ results: [] }), first: async () => null, run: async () => ({}) }; } }) };
  await searchWorkoutLibrary(db, { sport: 'ride' }, { date: '2026-11-30' }).catch(() => null);
  const memory = calls.find(c => /workout_schedule_links/.test(c.sql) && /family/.test(c.sql));
  assert.ok(memory, 'family query ran');
  assert.match(memory.sql, /scheduled_date<\?/);
  assert.deepEqual(memory.args.slice(-2), ['2026-11-16', '2026-11-30']);
});

test('19: a one-sided exercise keeps its drop sets on a swap too', () => {
  const date = '2026-11-30', name = 'Bulgarian Split Squat';
  const row = (type, n, side, kg) => [type, name, String(n), kg, type === 'DROP' ? 'max' : '8–12', '', '', '', 'FALSE', '', '', 'FALSE', '', side, type === 'DROP' ? 'D' : 'M'];
  const values = planValues({ date, rows: [row('WORK', 1, 'L', '20'), row('WORK', 1, 'P', '20'), row('WORK', 2, 'L', '20'), row('WORK', 2, 'P', '20'), row('DROP', 2, 'L', '15'), row('DROP', 2, 'P', '15')] });
  const to = Object.keys(EXERCISES).find(n => n !== name && EXERCISES[n].muscle === EXERCISES[name].muscle && !EXERCISES[n].warmup && /split|lunge/i.test(n));
  const action = prepareGymSwap({ values, history: [] }, name, to, 'r');
  assert.equal(action.replacementRows.filter(r => r[0] === 'DROP').length >= 1, true, action.replacementRows.map(r => r[0] + r[13]).join());
});

