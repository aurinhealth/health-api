import test from 'node:test';
import assert from 'node:assert/strict';
import { generateStrengthPlan, goalReps, recommendedGoal, EXERCISES } from '../src/strength-generator.js';
import { stretchingFor, warmupFor, routinesRow, readRoutines } from '../src/stretching.js';
import { planValues } from '../src/gym-plan-store.js';
import { normalizeTraining } from '../src/onboarding.js';
import { strengthPlanToIntervalsEvent } from '../src/intervals-strength.js';

const L_WARM = () => 'Rozcvička';
const context = (trainingSetup = {}) => ({ date: '2026-10-14', strength: { recentCompletedSets: [] }, cycling: { recentActivities: [], plannedWorkouts: [] }, recovery: {}, trainingSetup: { equipment: 'gym', ...trainingSetup } });
const work = plan => plan.rows.filter(r => r[0] === 'WORK');
const rest = row => Number(String(row[9]).match(/\[Pauza (\d+) s\]/)?.[1]);
const mainLift = plan => work(plan).find(r => EXERCISES[r[1]].warmup);

test('the gym goal sets the reps and rests of the main lifts', () => {
  const strength = generateStrengthPlan(context({ goal: 'strength', experience: 'regular' }), { durationMinutes: 75 });
  const fitness = generateStrengthPlan(context({ goal: 'fitness', experience: 'regular' }), { durationMinutes: 75 });
  assert.equal(mainLift(strength)[4], '3–6');
  assert.equal(mainLift(fitness)[4], '12–15');
  assert.ok(rest(mainLift(strength)) > rest(mainLift(fitness)));
  assert.ok(work(fitness).every(r => rest(r) <= 75));
  assert.match(strength.rationale, /Cíl síla|Goal strength/);
  assert.equal(strength.goal, 'strength');
});

test('a beginner lifts 6–8 for strength and an experienced athlete gets one more main set', () => {
  const press = EXERCISES['Dumbbell Bench Press'];
  assert.equal(goalReps(press, 'strength', 'beginner'), '6–8');
  assert.equal(goalReps(press, 'strength', 'experienced'), '3–6');
  assert.equal(goalReps(press, 'auto', 'regular'), press.reps);
  assert.equal(goalReps(EXERCISES['Dead Bug'], 'fitness', 'regular'), EXERCISES['Dead Bug'].reps);
  const sets = plan => work(plan).filter(r => r[1] === mainLift(plan)[1]).length;
  const regular = generateStrengthPlan(context({ goal: 'strength', experience: 'regular' }), { durationMinutes: 120 });
  const experienced = generateStrengthPlan(context({ goal: 'strength', experience: 'experienced' }), { durationMinutes: 120 });
  assert.ok(sets(experienced) >= sets(regular));
  const beginner = generateStrengthPlan(context({ goal: 'strength', experience: 'beginner' }), { durationMinutes: 60 });
  assert.ok(work(beginner).every(r => r[11] !== 'TRUE'));
});

test('stretching follows the muscles worked, fits the time and can be turned off', () => {
  const plan = generateStrengthPlan(context(), { durationMinutes: 60, focus: 'lower' });
  assert.ok(plan.stretching.items.length >= 3 && plan.stretching.items.length <= 5);
  // A lower-body day ends lying down (audit pestrosti 14d).
  assert.equal(plan.stretching.items.at(-1).id, 'breathing_90_90');
  assert.ok(plan.stretching.items.some(x => ['hip_flexor', 'hamstring', 'quad', 'figure_four'].includes(x.id)));
  assert.ok(plan.timing.totalSeconds <= 3600 && plan.timing.routineSeconds === plan.stretching.seconds + plan.warmup.seconds);
  const off = generateStrengthPlan(context({ stretching: false, warmup: false }), { durationMinutes: 60 });
  assert.equal(off.stretching, null);
  assert.equal(off.warmup, null);
  assert.equal(off.timing.routineSeconds, 0);
  // Turned off, they are still offered switched off for the day.
  assert.ok(off.spare.warmup.items.length && off.spare.stretching.items.length);
  const offered = readRoutines(planValues(off));
  assert.deepEqual(offered.off, ['warmup', 'stretching']);
  assert.deepEqual(offered.warmup.items, off.spare.warmup.items);
  assert.equal(plan.spare, null);
  assert.equal(stretchingFor([['WARMUP', 'Dumbbell Bench Press']], name => EXERCISES[name]?.muscle), null);
});

test('stretching is stored in the plan header and sent to Intervals.icu', () => {
  const plan = generateStrengthPlan(context(), { durationMinutes: 60, focus: 'upper' });
  const values = planValues(plan);
  assert.equal(values[5][0], 'Rozcvička a protažení');
  assert.deepEqual(readRoutines(values).stretching.items, plan.stretching.items);
  assert.deepEqual(readRoutines(values).warmup.items, plan.warmup.items);
  assert.equal(values[6][0], 'Typ');
  assert.deepEqual(routinesRow({}), []);
  assert.deepEqual(readRoutines([[], [], [], [], [], []]), { warmup: null, stretching: null });
  const description = strengthPlanToIntervalsEvent(plan).description;
  assert.match(description, /Protažení na konci|Stretching at the end/);
  assert.ok(description.indexOf(L_WARM()) < description.indexOf('1. '));
});

test('the training setup keeps the goal and the stretching switch', () => {
  assert.equal(normalizeTraining({ goal: 'strength' }).goal, 'strength');
  assert.equal(normalizeTraining({ goal: 'bulk' }).goal, 'auto');
  assert.equal(normalizeTraining({ goal: 'muscle_fitness' }).goal, 'muscle_fitness');
  assert.equal(normalizeTraining({}).stretching, true);
  assert.equal(normalizeTraining({ stretching: false }).stretching, false);
});

test('the goal follows the main sport while it is automatic', () => {
  assert.equal(recommendedGoal('cycling', 'regular'), 'strength_muscle');
  assert.equal(recommendedGoal('cycling', 'beginner'), 'muscle');
  assert.equal(recommendedGoal('running', 'experienced'), 'muscle_fitness');
  assert.equal(recommendedGoal('general', 'regular'), 'auto');
  const rider = generateStrengthPlan({ ...context({ experience: 'regular' }), profile: { mainSport: 'cycling' } }, { durationMinutes: 75 });
  const runner = generateStrengthPlan({ ...context({ experience: 'regular' }), profile: { mainSport: 'running' } }, { durationMinutes: 75 });
  assert.equal(rider.goal, 'strength_muscle');
  assert.equal(mainLift(rider)[4], '5–8');
  assert.equal(mainLift(runner)[4], '8–12');
  assert.match(rider.rationale, /podle tvého sportu|from your sport/);
  const chosen = generateStrengthPlan({ ...context({ goal: 'fitness' }), profile: { mainSport: 'cycling' } }, { durationMinutes: 75 });
  assert.equal(chosen.goal, 'fitness');
});

test('each stretch has steps, a visual guide and two rounds for the muscles worked most', () => {
  const plan = generateStrengthPlan(context(), { durationMinutes: 90, focus: 'lower' });
  for (const item of plan.stretching.items) {
    assert.ok(item.steps.length >= 2);
    if (item.video) assert.match(item.video, /^[a-zA-Z0-9_-]{11}$/);
    if (item.video && !item.photos.length) continue;
    assert.equal(item.photos.length, 2);
    assert.match(item.photos[0], /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\/main\/exercises\/\w/);
  }
  assert.deepEqual(plan.stretching.items.map(x => x.rounds), [2, 2, 1, 1, 1]);
  assert.ok(plan.stretching.minutes >= 5 && plan.stretching.minutes <= 9);
});

test('the warm-up moves fit the session and the cardio is its own part', () => {
  const upper = generateStrengthPlan(context(), { durationMinutes: 60, focus: 'upper' });
  const lower = generateStrengthPlan(context(), { durationMinutes: 60, focus: 'lower' });
  assert.ok(upper.warmup.items.every(x => x.id !== 'cardio'));
  assert.equal(upper.warmup.items.length, 3);
  const short = generateStrengthPlan(context(), { durationMinutes: 30 });
  assert.ok(short.warmup.minutes + short.stretching.minutes <= 8);
  assert.ok(upper.warmup.items.some(x => ['arm_circles', 'chest_openers', 'band_pull_apart', 'stick_pass_through', 'open_book', 'quadruped_rotation'].includes(x.id)));
  assert.ok(lower.warmup.items.some(x => ['worlds_greatest', 'squat', 'leg_swings', 'hip_circles', 'bridge', 'squat_to_stand', 'spiderman', 'hip_flexor_rock'].includes(x.id)));
  assert.ok(upper.warmup.minutes >= 1 && upper.warmup.minutes <= 8);
  assert.equal(warmupFor([], () => null), null);
  // An hour starts with 5 min on the bike: 10 left 42 min of lifting and 2 sets of everything (training review 2026-12-18, point 22).
  assert.deepEqual(upper.cardio, { type: 'exercise_bike', start: 5, end: null, length: 0 });
  assert.equal(generateStrengthPlan(context({ warmupCardio: false }), { durationMinutes: 60, focus: 'upper' }).cardio, null);
  const long = generateStrengthPlan(context({ cardio: 'both', cardioType: 'treadmill', stations: ['treadmill'] }), { durationMinutes: 90 });
  const remaining = 30 - long.warmup.minutes - long.stretching.minutes - 10;
  assert.deepEqual(long.cardio, { type: 'treadmill', start: 10, end: Math.min(15, remaining), length: 0 });
  // The lifting keeps two thirds of an hour: both cardio parts give way (start to 5 min, the end to what is left).
  assert.deepEqual(generateStrengthPlan(context({ cardio: 'both', cardioType: 'treadmill', stations: ['treadmill'] }), { durationMinutes: 60 }).cardio, { type: 'treadmill', start: 5, end: 7, length: 0 });
  assert.equal(normalizeTraining({ warmupCardio: false }).cardio, 'none');
  assert.equal(normalizeTraining({}).cardio, 'start');
  assert.equal(normalizeTraining({ cardio: 'end' }).warmupCardio, false);
  assert.equal(normalizeTraining({}).cardioLength, 0);
  assert.deepEqual(normalizeTraining({}).cardioFavourites, [10, 15, 20]);
  assert.equal(normalizeTraining({ cardioLength: 25 }).cardioLength, 25);
  assert.deepEqual(normalizeTraining({ cardioFavourites: [5, 25] }).cardioFavourites, [5, 25]);
});

test('warm-up and stretching moves that need a station only come with it', () => {
  const rows = ['back', 'shoulders', 'traps', 'chest'].map(m => ['WORK', m]);
  const ids = (stations, fn) => fn(rows, n => n, { count: 20, stations }).items.map(x => x.id);
  assert.ok(!ids(undefined, warmupFor).includes('scapular_pullup'));
  assert.ok(!ids([], warmupFor).includes('dumbbell_halo'));
  assert.ok(ids(['pullup_bar', 'dumbbells'], warmupFor).includes('scapular_pullup'));
  assert.ok(ids(['foam_roller'], stretchingFor).includes('foam_roller_thoracic'));
  assert.ok(!ids([], stretchingFor).includes('dead_hang'));
  const item = warmupFor(rows, n => n, { count: 20 }).items.find(x => x.id === 'open_book');
  assert.match(item.video, /^[\w-]{11}$/);
});

test('cardio options follow the place, the jump rope always fits', async () => {
  const { cardioOptions, cardioType, cardioFor, routinesRow, readRoutines: read } = await import('../src/stretching.js');
  assert.deepEqual(cardioOptions([]).map(o => o.id), ['jump_rope']);
  assert.deepEqual(cardioOptions(['treadmill', 'exercise_bike']).map(o => o.id), ['exercise_bike', 'treadmill', 'jump_rope']);
  assert.equal(cardioType({ cardioType: 'rowing_ergometer', stations: ['treadmill'] }), 'treadmill');
  assert.equal(cardioFor({ cardio: 'none' }), null);
  const row = routinesRow({ cardio: { type: 'treadmill', start: null, end: 10 } });
  assert.deepEqual(read([[], [], [], [], [], row]).cardio, { type: 'treadmill', start: null, end: 10, length: 0 });
});

test('cardio runs without a limit unless a length is chosen, favourites stay tidy', async () => {
  const { cardioFor, cardioLength, cardioFavourites, routinesRow, readRoutines: read } = await import('../src/stretching.js');
  assert.deepEqual(cardioFor({ cardio: 'start' }), { type: 'exercise_bike', start: 5, end: null, length: 0 });
  assert.deepEqual(cardioFor({ cardio: 'both', cardioLength: 7 }), { type: 'exercise_bike', start: 7, end: 7, length: 7 });
  assert.equal(cardioLength(0), 0);
  assert.equal(cardioLength('abc'), 0);
  assert.equal(cardioLength(90), 60);
  assert.equal(cardioLength(6.6), 7);
  assert.deepEqual(cardioFavourites(undefined), [10, 15, 20]);
  assert.deepEqual(cardioFavourites([]), []);
  assert.deepEqual(cardioFavourites([20, 7, 7, 0, 61, 'x', 12, 30, 40, 50, 60]), [7, 12, 20, 30, 40, 50]);
  // A plan stored before the stopwatch: no limit.
  const row = routinesRow({ cardio: { type: 'treadmill', start: 10, end: null } });
  assert.equal(read([[], [], [], [], [], row]).cardio.length, 0);
  const timed = routinesRow({ cardio: { type: 'treadmill', start: 9, end: null, length: 9 } });
  assert.equal(read([[], [], [], [], [], timed]).cardio.length, 9);
});

test('typical extra minutes follow the session length and the switches', async () => {
  const { typicalExtraMinutes } = await import('../src/stretching.js');
  const all = typicalExtraMinutes();
  // Cardio has no limit by default: it counts its suggested minutes inside the session (Petr 2026-12-10).
  assert.ok(all[60].warmup > 0 && all[60].stretching > 0 && all[60].cardio === 5);
  // The three parts never take more than a third of the session.
  for (const minutes of [30, 45, 60, 75, 90]) for (const setup of [{}, { cardio: 'both' }, { cardio: 'both', cardioLength: 20 }]) { const e = typicalExtraMinutes(setup)[minutes]; assert.ok(e.warmup + e.cardio + e.stretching <= Math.floor(minutes / 3), minutes + ' ' + JSON.stringify(e)); }
  assert.ok(all[30].warmup <= all[90].warmup);
  assert.equal(typicalExtraMinutes({ warmupCardio: false, cardioLength: 12 })[60].cardio, 0);
  assert.equal(typicalExtraMinutes({ cardioLength: 12 })[60].cardio, 12);
  // Both ends of 7 min fit into 90 minutes; in an hour the end gives way to the lifting.
  assert.equal(typicalExtraMinutes({ cardio: 'both', cardioLength: 7 })[90].cardio, 14);
  assert.equal(typicalExtraMinutes({ cardio: 'both', cardioLength: 7 })[60].cardio, 12);
  const off = typicalExtraMinutes({ warmup: false, stretching: false, cardio: 'none' });
  assert.deepEqual(off[60], { warmup: 0, cardio: 0, stretching: 0 });
});
