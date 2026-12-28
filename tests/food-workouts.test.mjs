import test from 'node:test';
import assert from 'node:assert/strict';
import { usualTime, foodWorkouts, FALLBACK_TIME, workoutFuel } from '../src/food-workouts.js';

// 2026-12-01 is a Tuesday; the Tuesdays before it.
const history = [
  { date: '2026-11-24', time: '17:40', sport: 'ride' },
  { date: '2026-11-17', time: '18:05', sport: 'ride' },
  { date: '2026-11-10', time: '17:50', sport: 'ride' },
  { date: '2026-11-25', time: '06:30', sport: 'ride' },
  { date: '2026-11-24', time: '07:00', sport: 'run' }
];

test('the usual start is the median of that sport on that weekday, to 15 minutes', () => {
  assert.equal(usualTime(history, 'ride', '2026-12-01'), '17:45');
  assert.equal(usualTime(history, 'run', '2026-12-01'), '07:00');
  assert.equal(usualTime(history, 'swim', '2026-12-01'), null);
});

test('a planned session without a time goes to its usual time, else 17:00, marked as a guess', async () => {
  const training = { planned: [
    { id: 'planned:1', type: 'Ride', name: 'Endurance', start: '2026-12-01T00:00:00', durationHours: 2 },
    { id: 'planned:2', type: 'Swim', name: 'Swim', start: '2026-12-01T00:00:00', durationHours: 1 }
  ] };
  let reads = 0;
  const list = await foodWorkouts('2026-12-01', training, async () => { reads++; return history; });
  assert.equal(reads, 1);
  const ride = list.find(w => w.sport === 'ride'), swim = list.find(w => w.sport === 'swim');
  assert.deepEqual([ride.time, ride.guessed, ride.minutes], ['17:45', true, 120]);
  assert.deepEqual([swim.time, swim.guessed], [FALLBACK_TIME, true]);
});

test('a session with its own time keeps it and the history is not read', async () => {
  let reads = 0;
  const list = await foodWorkouts('2026-12-01', { planned: [{ id: 'planned:3', type: 'Run', name: 'Run', start: '2026-12-01T12:30:00', durationHours: 0.75 }] }, async () => { reads++; return []; });
  assert.equal(reads, 0);
  assert.deepEqual([list[0].time, list[0].guessed], ['12:30', false]);
});

test('a ride or run cell: what to eat on the way, and to drink per hour from an hour on', () => {
  assert.equal(workoutFuel({ sport: 'ride', minutes: 45, title: 'Endurance' }), null);
  assert.deepEqual(workoutFuel({ sport: 'ride', minutes: 60, title: 'Endurance' }), { eatKcal: 120, carbsPerHour: 30, eatKcalPerHour: 120 });
  assert.deepEqual(workoutFuel({ sport: 'ride', minutes: 120, title: 'Endurance' }), { eatKcal: 480, carbsPerHour: 60, eatKcalPerHour: 240, drinkMlPerHour: 600 });
  // A beginner's cap, as on the workout card.
  assert.deepEqual(workoutFuel({ sport: 'ride', minutes: 240, title: 'Endurance' }, { ride: { level: 'beginner' } }), { eatKcal: 960, carbsPerHour: 60, eatKcalPerHour: 240, drinkMlPerHour: 600 });
  assert.deepEqual(workoutFuel({ sport: 'run', minutes: 75, title: 'Easy run' }).drinkMlPerHour, 500);
  assert.equal(workoutFuel({ sport: 'swim', minutes: 90, title: 'Swim' }), null);
  assert.equal(workoutFuel({ sport: 'strength', minutes: 60, title: 'Gym' }), null);
});

test('a recovery ride eats by the recovery row: 30 g/h from 90 min, nothing below', () => {
  assert.equal(workoutFuel({ sport: 'ride', minutes: 120, title: 'Recovery spin' }).eatKcal, Math.round(30 * 2 * 4 / 10) * 10);
  assert.equal(workoutFuel({ sport: 'ride', minutes: 75, title: 'Regenerace' }).eatKcal, undefined);
  assert.equal(workoutFuel({ sport: 'ride', minutes: 120, title: 'Endurance' }).eatKcal, Math.round(60 * 2 * 4 / 10) * 10);
});

test('a late usual start stays that evening, not 00:00 of the same day (audit F13)', () => {
  const late = [{ date: '2026-11-24', time: '23:55', sport: 'run' }];
  assert.equal(usualTime(late, 'run', '2026-12-01'), '23:45');
});

test('the usual time reads watch workouts from Apple Health and Google too (audit F4)', async () => {
  const { createD1 } = await import('./helpers/d1.mjs');
  const { workoutHistory } = await import('../src/food-workouts.js');
  const db = createD1();
  db.sqlite.exec(`CREATE TABLE health_datapoints (id INTEGER PRIMARY KEY, user_id INTEGER, source_family TEXT, data_type TEXT, external_id TEXT, start_time TEXT, payload_json TEXT, record_role TEXT)`);
  const add = (family, dataType, start, payload, role = null) => db.sqlite.prepare("INSERT INTO health_datapoints (user_id, source_family, data_type, external_id, start_time, payload_json, record_role) VALUES (7, ?, ?, ?, ?, ?, ?)")
    .run(family, dataType, family + start, start, JSON.stringify(payload), role);
  add('apple-health', 'exercise', '2026-11-24T06:30:00Z', { exercise: { exerciseType: 'RUNNING' } });
  add('google-wearables', 'exercise', '2026-11-17T06:30:00Z', { exercise: { exerciseType: 'BIKING' } });
  add('apple-health', 'exercise', '2026-11-10T06:30:00Z', { exercise: { exerciseType: 'RUNNING' } }, 'duplicate');
  add('intervals', 'activity', '2026-11-03T16:00:00Z', { type: 'Ride' });
  const rows = await workoutHistory(db, 7, '2026-12-01');
  assert.deepEqual(rows.map(r => r.sport).sort(), ['ride', 'ride', 'run']);
});
