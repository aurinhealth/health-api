// Audit pestrosti tréninků 2026-11-30, body B–J (Petr "Souhlas s body").
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStrengthPlan, EXERCISES, tempoCue } from '../src/strength-generator.js';
import { warmupFor, stretchingFor, routineMoves } from '../src/stretching.js';
import { rankWorkoutCandidates } from '../src/workout-library.js';
import { withLang } from '../src/lang.js';
import { exercisePhotos } from '../src/exercise-photos.js';

const context = (extra = {}, sets = []) => ({ date: '2026-11-30', strength: { recentCompletedSets: sets, plannedSessions: [] }, cycling: { recentActivities: [], plannedWorkouts: [] }, recovery: {}, trainingSetup: { equipment: 'gym' }, ...extra });
const work = plan => [...new Set(plan.rows.filter(r => r[0] === 'WORK').map(r => r[1]))];
const done = (date, exercise) => [1, 2, 3].map(n => ({ workout_date: date, type: 'WORK', exercise, set_no: n, actual_kg: 20, actual_reps: 12, rpe: 8, completed: 1 }));
const muscleOf = name => name;

test('B: an accessory done 6 days ago gives way to another of its muscle and comes back within 14 days', () => {
  const biceps = sets => work(generateStrengthPlan(context({}, sets), { durationMinutes: 75, focus: 'upper' })).filter(n => EXERCISES[n]?.muscle === 'biceps');
  const first = biceps([])[0];
  assert.ok(first);
  assert.notEqual(biceps(done('2026-11-24', first))[0], first);
  assert.equal(biceps(done('2026-11-18', first))[0], first);
});

test('C: a one-leg exercise is required on a leg day only for runners and triathletes', () => {
  const one = plan => work(plan).filter(n => EXERCISES[n]?.unilateral && ['quads', 'glutes'].includes(EXERCISES[n].muscle)).length;
  const runner = generateStrengthPlan(context({ profile: { mainSport: 'running' } }), { focus: 'lower', durationMinutes: 60 });
  assert.ok(one(runner) >= 1, work(runner).join());
  const lifters = ['2026-11-30', '2026-12-03', '2026-12-07', '2026-12-10'].map(date => generateStrengthPlan(context({ date, profile: { mainSport: 'cycling' } }), { focus: 'lower', durationMinutes: 60 }));
  assert.ok(lifters.some(p => one(p) === 0) || lifters.every(p => one(p) <= 1), lifters.map(p => work(p).join()).join(' | '));
});

test('D: the cable single-leg curl starts at a realistic weight', () => {
  assert.equal(EXERCISES['Single-Leg Lying Cable Leg Curl'].baseKg, 12.5);
});

test('F: the underhand lat pulldown is a grip of the lat pulldown with texts and photos', () => {
  const def = EXERCISES['Underhand Lat Pulldown'];
  assert.equal(def.variantOf, 'Lat Pulldown');
  assert.ok(def.grip && def.warmup);
  assert.equal(exercisePhotos('Underhand Lat Pulldown').length, 2);
});

test('G: a short tempo cue by goal and level, none for core', () => {
  const bench = EXERCISES['Dumbbell Bench Press'];
  assert.match(tempoCue(bench, 'strength_muscle', 'regular'), /spouštěcí fáze 2–3 s, zvedací fáze s důrazem/);
  assert.match(tempoCue(bench, 'muscle', 'regular'), /3 s/);
  assert.match(tempoCue(bench, 'muscle', 'beginner'), /bez odrazu/);
  assert.equal(tempoCue(EXERCISES['Cable Crunch'], 'muscle', 'regular'), '');
  // An endurance athlete lifts the loaded leg exercises with intent; a beginner or after a break in a steady rhythm.
  const squat = EXERCISES['Barbell Back Squat'];
  for (const name of ['Barbell Back Squat', 'Leg Press', 'Dumbbell Reverse Lunge', 'Dumbbell Step-Up', 'Hip Thrust Machine']) {
    assert.equal(tempoCue(EXERCISES[name], 'strength_muscle', 'regular', false, 'cycling', name), 'tempo: dolů 2–3 s, nahoru výbušně', name);
  }
  assert.equal(tempoCue(squat, 'muscle_fitness', 'beginner', false, 'running'), 'tempo: dolů 2 s, nahoru 1 s');
  assert.equal(tempoCue(squat, 'muscle_fitness', 'regular', true, 'triathlon'), 'tempo: dolů 2 s, nahoru 1 s');
  assert.match(tempoCue(squat, 'strength_muscle', 'regular', false, 'strength'), /zvedací fáze s důrazem/);
  assert.match(tempoCue(bench, 'strength_muscle', 'regular', false, 'cycling'), /zvedací fáze s důrazem/);
  assert.equal(tempoCue(EXERCISES['Bodyweight Squat'], 'muscle_fitness', 'regular', false, 'running').includes('výbušně'), false);
  assert.equal(tempoCue(EXERCISES['Pause Squat'], 'strength_muscle', 'regular', false, 'cycling'), '');
  for (const name of ['Leg Extension', 'Glute-Focused Back Extension', 'Reverse Hyperextension', 'Dumbbell Overhead Squat', 'Dumbbell Lateral Lunge', 'Alternating Goblet Curtsy Lunge', 'Dumbbell Cossack Squat', 'Dumbbell Thruster']) {
    assert.ok(EXERCISES[name], name);
    assert.equal(tempoCue(EXERCISES[name], 'strength_muscle', 'regular', false, 'cycling', name).includes('výbušně'), false, name);
  }
  assert.match(withLang('en', () => tempoCue(bench, 'strength', 'regular')), /lowering phase 2–3 s, lifting phase with intent/);
  const plan = generateStrengthPlan(context({ trainingSetup: { equipment: 'gym', goal: 'strength_muscle', experience: 'regular' } }), { durationMinutes: 60 });
  assert.ok(plan.rows.some(r => r[0] === 'WORK' && /tempo:/.test(r[9])));
});

test('H: a leg day ends with lying breathing, an upper day with the child\'s pose', () => {
  const legs = [...Array(6).fill(['WORK', 'quads']), ...Array(3).fill(['WORK', 'hamstrings'])];
  const upper = [...Array(6).fill(['WORK', 'chest']), ...Array(3).fill(['WORK', 'back'])];
  assert.equal(stretchingFor(legs, muscleOf, { count: 3 }).items.at(-1).id, 'breathing_90_90');
  assert.equal(stretchingFor(upper, muscleOf, { count: 3 }).items.at(-1).id, 'child');
  assert.ok(routineMoves().stretching.some(m => m.id === 'breathing_90_90'));
});

test('I: the warm-up goes from the floor to kneeling to standing', () => {
  const FLOOR = ['active_hamstring', 'hip_fallout', 'thread_needle', 'scapular_knees', 'prone_w_y', 'worlds_greatest', 'bridge', 'cat_cow', 'hip_switch_90_90', 'frog_rock_back', 'open_book', 'quadruped_rotation', 'spiderman'];
  const rank = id => FLOOR.includes(id) ? 0 : ['hip_flexor_rock', 'ankle_rocks'].includes(id) ? 1 : 2;
  const legs = [...Array(4).fill(['WORK', 'quads']), ...Array(3).fill(['WORK', 'glutes']), ...Array(3).fill(['WORK', 'back'])];
  for (let d = 1; d <= 20; d++) {
    const ids = warmupFor(legs, muscleOf, { minutes: 8, date: '2026-11-' + String(d).padStart(2, '0'), sport: 'cycling' }).items.map(i => i.id);
    assert.deepEqual(ids.map(rank), [...ids.map(rank)].sort((a, b) => a - b), ids.join());
  }
});

test('J: band activation by the day, only with a band', () => {
  const bands = ['resistance_bands'];
  const push = [...Array(4).fill(['WORK', 'chest']), ...Array(4).fill(['WORK', 'shoulders'])];
  const pull = [...Array(4).fill(['WORK', 'rear_delts']), ...Array(4).fill(['WORK', 'back'])];
  const legs = [...Array(4).fill(['WORK', 'hamstrings']), ...Array(4).fill(['WORK', 'glutes'])];
  const over = (rows, id) => Array.from({ length: 30 }, (_, i) => '2026-11-' + String(i + 1).padStart(2, '0')).some(date => warmupFor(rows, muscleOf, { count: 4, date, stations: bands }).items.some(x => x.id === id));
  assert.ok(over(push, 'band_chest_press') && over(push, 'band_external_rotation') && over(push, 'band_overhead_pull_apart'));
  assert.ok(over(pull, 'band_face_pull'));
  assert.ok(over(legs, 'band_good_morning'));
  const none = Array.from({ length: 30 }, (_, i) => '2026-11-' + String(i + 1).padStart(2, '0')).flatMap(date => warmupFor(pull, muscleOf, { count: 4, date, stations: ['dumbbells'] }).items.map(x => x.id));
  assert.ok(!none.some(id => id.startsWith('band_')), 'no band without one');
});

test('E: among equally good easy workouts, the family done longest ago wins', () => {
  const w = (id, family) => ({ id, family, primary_system: 'endurance', duration_minutes: 60, difficulty: 3, target_load: 40 });
  const ranked = rankWorkoutCandidates([w('a', 'endurance'), w('b', 'cadence'), w('c', 'progressive')], { system: 'endurance', durationMinutes: 60 }, { recentFamilies: [{ family: 'endurance', days: 1 }, { family: 'cadence', days: 4 }, { family: 'progressive', days: 12 }] });
  assert.deepEqual(ranked.map(x => x.id), ['c', 'b', 'a']);
});
