import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gymAlternatives } from '../src/gym-catalog.js';

// Training review 2026-12-18, point 23: a swapped-in exercise kept 90 s of
// rest, the catalogue's reps and the day's full load, and a drop set or a set
// to failure went over to a heavy lift.
const date = '2026-12-19';
const row = (exercise, kg, set) => ({ workout_date: '2026-12-12', type: 'WORK', exercise, set_no: set, actual_kg: kg, actual_reps: 5, planned_reps: '3–6', rpe: 8, completed: 1 });
const alt = (from, to, start = {}, history = []) => gymAlternatives(from, history, [], {}, () => true, { experience: 'regular', ...start }, date).find(a => a.name === to);

test('the new exercise gets its own rest in the note the app reads', () => {
  const front = alt('Barbell Back Squat', 'Barbell Front Squat', { goal: 'strength' });
  assert.equal(front.rest, 180);
  assert.match(front.note, /\[Pauza 180 s\]$/);
  const curl = alt('Dumbbell Curl', 'Cable Curl', { goal: 'muscle' });
  assert.equal(curl.rest, 75);
  assert.match(curl.note, /\[Pauza 75 s\]$/);
});

test('reps follow the gym goal, not the catalogue', () => {
  assert.equal(alt('Barbell Back Squat', 'Barbell Front Squat', { goal: 'strength' }).reps, '3–6');
  assert.equal(alt('Barbell Back Squat', 'Barbell Front Squat', { goal: 'muscle_fitness' }).reps, '8–12');
});

test('a lighter day plans the new exercise lighter too', () => {
  const history = [1, 2, 3].map(n => row('Barbell Front Squat', 80, n));
  const full = alt('Barbell Back Squat', 'Barbell Front Squat', {}, history).kg;
  const yellow = alt('Barbell Back Squat', 'Barbell Front Squat', { dayFactor: 0.85 }, history).kg;
  assert.ok(full >= 80, String(full));
  assert.ok(yellow < full && yellow <= full * 0.86 + 2.5, `${yellow} of ${full}`);
});

test('only an isolation exercise keeps a drop set or a set to failure', () => {
  assert.equal(alt('Barbell Back Squat', 'Barbell Front Squat').isolation, false);
  assert.equal(alt('Dumbbell Curl', 'Cable Curl').isolation, true);
});

test('the route works out the goal and the day from the plan', () => {
  const source = readFileSync(new URL('../src/routes-gym.js', import.meta.url), 'utf8');
  const route = source.slice(source.indexOf("'/app/api/gym/alternatives'"), source.indexOf("'/app/api/gym/alternatives'") + 3000);
  assert.match(route, /recommendedGoal\(/);
  assert.match(route, /dayFactor/);
});


test('the swap load is estimated for the goal reps', () => {
  const history = [1, 2, 3].map(n => ({ ...row('Barbell Front Squat', 80, n), actual_reps: 8, planned_reps: '6–8' }));
  const strength = alt('Barbell Back Squat', 'Barbell Front Squat', { goal: 'strength' }, history).kg;
  const fitness = alt('Barbell Back Squat', 'Barbell Front Squat', { goal: 'fitness' }, history).kg;
  assert.ok(fitness < strength, `${fitness} vs ${strength}`);
});
