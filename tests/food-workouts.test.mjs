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
  assert.deepEqual(workoutFuel({ sport: 'ride', minutes: 60, title: 'Endurance' }), { eatKcal: 120 });
  assert.deepEqual(workoutFuel({ sport: 'ride', minutes: 120, title: 'Endurance' }), { eatKcal: 480, drinkMlPerHour: 600 });
  // A beginner's cap, as on the workout card.
  assert.deepEqual(workoutFuel({ sport: 'ride', minutes: 240, title: 'Endurance' }, { ride: { level: 'beginner' } }), { eatKcal: 960, drinkMlPerHour: 600 });
  assert.deepEqual(workoutFuel({ sport: 'run', minutes: 75, title: 'Easy run' }).drinkMlPerHour, 500);
  assert.equal(workoutFuel({ sport: 'swim', minutes: 90, title: 'Swim' }), null);
  assert.equal(workoutFuel({ sport: 'strength', minutes: 60, title: 'Gym' }), null);
});

test('a recovery ride eats by the recovery row: 30 g/h from 90 min, nothing below', () => {
  assert.equal(workoutFuel({ sport: 'ride', minutes: 120, title: 'Recovery spin' }).eatKcal, Math.round(30 * 2 * 4 / 10) * 10);
  assert.equal(workoutFuel({ sport: 'ride', minutes: 75, title: 'Regenerace' }).eatKcal, undefined);
  assert.equal(workoutFuel({ sport: 'ride', minutes: 120, title: 'Endurance' }).eatKcal, Math.round(60 * 2 * 4 / 10) * 10);
});
