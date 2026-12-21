// The exercise names without brands (2026-12-21): what an athlete saved under
// an old name (sets, plans, notes, thumbs, pins, videos) is found under the new one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createD1 } from './helpers/d1.mjs';
import { RENAMED_EXERCISES, EXERCISE_ALIASES, currentName, normalizeExerciseName, parseRenamed, renamedPlan, storedNames } from '../src/strength-normalization.js';
import { EXERCISES, fitsEquipment, painfulExercises, unwantedExercises } from '../src/strength-generator.js';
import { gymExerciseCatalog } from '../src/gym-catalog.js';
import { stationExercises } from '../src/gym-equipment.js';
import { exercisePhotos } from '../src/exercise-photos.js';
import { exerciseNotes, saveExerciseNote } from '../src/exercise-notes.js';
import { exerciseLiked, exercisePreferences, saveExerciseFeedback } from '../src/exercise-feedback.js';
import { pinnedExercises, savePinnedExercises } from '../src/pinned-exercises.js';
import { ownExerciseVideo, saveOwnExerciseVideo } from '../src/exercise-technique.js';
import { ensureGymPlans, planValues, readGymPlan, saveGymPlan } from '../src/gym-plan-store.js';
import { getStrengthHistory, importStrengthHistory, withHistoryOf } from '../src/strength-history.js';
import { rememberChange, undoActivityChange } from '../src/activity-chat-edits.js';
import { applyGymChange, prepareGymRemove } from '../src/coach-gym-adjustment.js';
import { cleanTemplate } from '../src/workout-templates.js';

const db = () => Object.assign(createD1(), { userId: 1 });
const now = '2026-12-20T10:00:00Z';

test('every renamed exercise resolves to a catalogue exercise and no name keeps a brand', () => {
  assert.equal(Object.keys(RENAMED_EXERCISES).length, 211);
  for (const [old, name] of Object.entries(RENAMED_EXERCISES)) {
    assert.ok(EXERCISES[name], old + ' -> ' + name);
    assert.equal(EXERCISES[old], undefined, old + ' is still in the catalogue');
    assert.equal(normalizeExerciseName(old), name);
    assert.equal(normalizeExerciseName(name.toLowerCase()), name);
  }
  for (const name of Object.keys(EXERCISES)) {
    assert.equal(normalizeExerciseName(name), name, name + ' is read as another exercise');
    assert.doesNotMatch(name, /\bPrime\b|Pivot|Multi Flight|Hammer Strength|Low row|Selectorized|\bDB\b|Tricep\b/i);
    assert.match(name, /^[A-Z0-9]/);
    assert.doesNotMatch(name, /(?:^|[\s-])(?!on\b|to\b|a\b|and\b|with\b)[a-z]/, name + ' is not in title case');
  }
  for (const [alias, name] of Object.entries(EXERCISE_ALIASES)) assert.ok(EXERCISES[name], alias + ' leads to ' + name);
});

test('the exercise picker finds an exercise by its old and other usual names', () => {
  const find = q => gymExerciseCatalog().filter(e => (e.name + ' ' + e.search).toLowerCase().includes(q)).map(e => e.name);
  assert.ok(find('pivot leg press').includes('Leg Press'));
  assert.ok(find('low row').includes('Seated Cable Row'));
  assert.ok(find('suspension row').includes('TRX Row'));
});

test('video frames moved with their exercises', () => {
  for (const name of Object.keys(EXERCISES)) for (const photo of exercisePhotos(name).filter(p => p.startsWith('/exercise-frames/')))
    assert.ok(existsSync(new URL('../public' + photo, import.meta.url)), photo);
});

test('the crunch machine is one exercise, in a gym with either station', () => {
  assert.equal(normalizeExerciseName('Abs bench crunch'), 'Machine Crunch');
  const gym = stations => ({ equipment: 'custom', stations });
  assert.ok(fitsEquipment('Machine Crunch', gym(['abs_bench'])));
  assert.ok(fitsEquipment('Machine Crunch', gym(['ab_crunch_machine'])));
  assert.ok(!fitsEquipment('Machine Crunch', gym(['cables'])));
  assert.ok(fitsEquipment('Machine Crunch', 'gym'));
  assert.ok(stationExercises(['ab_crunch_machine']).includes('Machine Crunch'));
  assert.equal(EXERCISES['Machine Crunch'].baseKg, 30);
});

test('a sore part still leaves out the exercises that load it', () => {
  const avoid = pain => painfulExercises([pain]).avoid;
  const shoulder = avoid('Bolí mě rameno');
  for (const name of ['Incline Dumbbell Press', 'Incline Smith Machine Press', 'Dip', 'Bench Dip', 'Neutral-Grip High-Incline Dumbbell Press', 'Machine Chest Press', 'Reverse Snow Angel', 'Prone Lat Pull', 'Quadruped Shoulder Tap', 'Quadruped Palm Lift', 'Standing Machine Lateral Raise']) assert.ok(shoulder.has(name), name);
  for (const name of ['Quadruped Palm Lift', 'Quadruped Shoulder Tap', 'Dip', 'Bench Dip', 'V-Bar Triceps Pushdown']) assert.ok(avoid('Bolí mě zápěstí').has(name), name);
  assert.ok(avoid('Bolí mě achilovka').has('Eccentric Heel Drop'));
  assert.ok(avoid('Bolí mě záda').has('Back Extension'));
  // An exercise named in the note is not the sore part.
  assert.deepEqual(painfulExercises(['Bolí mě koleno po back extension']).parts.length, 1);
});

test('an exercise refused by its old name stays out', () => {
  assert.ok(unwantedExercises(['Nechci Pivot leg press']).includes('Leg Press'));
  assert.ok(unwantedExercises(['Vynech dips']).includes('Dip'));
  assert.ok(unwantedExercises(["Don't want DB bench press"]).includes('Dumbbell Bench Press'));
});

test('a note, a thumb, a pin and a video saved under the old name show under the new one', async () => {
  const d = db();
  await saveExerciseNote(d, { exercise: 'x', note: 'x' }); await saveExerciseFeedback(d, { exercise: 'x', liked: true });
  await savePinnedExercises(d, { pinned: ['x'] }); await saveOwnExerciseVideo(d, 'Barbell Row', 'https://youtu.be/aaaaaaaaaaa');
  const put = (table, columns, ...values) => d.sqlite.prepare(`INSERT INTO ${table}(user_id,exercise,${columns}) VALUES(1,?,?,?)`).run(...values);
  put('exercise_notes', 'note,updated_at', 'Pivot leg press', 'seat 4', now);
  put('exercise_preferences', 'liked,updated_at', 'Pivot leg press', 0, now);
  put('exercise_videos', 'url,updated_at', 'Pivot leg press', 'https://youtu.be/bbbbbbbbbbb', now);
  d.sqlite.exec(`INSERT INTO pinned_exercises(user_id,exercise,position,updated_at) VALUES(1,'Pivot leg press',2,'${now}'),(1,'Leg Press',3,'${now}')`);
  assert.equal((await exerciseNotes(d))['Leg Press'], 'seat 4');
  assert.deepEqual((await exercisePreferences(d)).disliked, ['Leg Press']);
  assert.equal(await exerciseLiked(d, 'Leg Press'), false);
  assert.equal((await ownExerciseVideo(d, 'Leg Press')).url, 'https://youtu.be/bbbbbbbbbbb');
  assert.deepEqual(await pinnedExercises(d), ['x', 'Leg Press']);
  // A change from the app (an older build still sends the old name) wins over the old row.
  await saveExerciseNote(d, { exercise: 'Pivot leg press', note: 'seat 5' }); await saveExerciseFeedback(d, { exercise: 'Leg Press', liked: true });
  await saveOwnExerciseVideo(d, 'Leg Press', 'https://youtu.be/ccccccccccc');
  assert.equal((await exerciseNotes(d))['Leg Press'], 'seat 5');
  assert.equal(await exerciseLiked(d, 'Leg Press'), true);
  assert.deepEqual((await exercisePreferences(d)).disliked, []);
  assert.equal((await ownExerciseVideo(d, 'Leg Press')).url, 'https://youtu.be/ccccccccccc');
  // Removing it removes both, so the old one does not come back.
  await saveExerciseNote(d, { exercise: 'Leg Press', note: '' }); await saveExerciseFeedback(d, { exercise: 'Leg Press', liked: null });
  await saveOwnExerciseVideo(d, 'Leg Press', '');
  assert.equal((await exerciseNotes(d))['Leg Press'], undefined);
  assert.equal(await exerciseLiked(d, 'Leg Press'), null);
  assert.equal(await ownExerciseVideo(d, 'Leg Press') ?? null, null);
});

test('sets logged under the old name are the history of the new one', async () => {
  const d = db();
  await importStrengthHistory(d, { date: '2026-12-01', sets: [{ type: 'WORK', exercise: 'Leg Press', setNo: 1, plannedKg: 100, plannedReps: '8', actualKg: 100, actualReps: 8 }] });
  d.sqlite.exec("UPDATE strength_sets SET exercise='Pivot leg press'");
  assert.equal((await getStrengthHistory(d))[0].exercise, 'Leg Press');
  assert.deepEqual(storedNames('Leg Press'), ['Leg Press', 'Pivot leg press']);
  assert.ok(storedNames('Machine Crunch').includes('Abs bench crunch'));
  assert.deepEqual(storedNames('My own lift'), ['My own lift']);
});

test('a plan saved before the renaming is read with the new names and can still be edited', async () => {
  const d = db(), date = '2026-12-22';
  await ensureGymPlans(d);
  const old = planValues({ date, planName: 'Legs', rows: [['WORK', 'Leg Press', '1', '100', '8–12'], ['WORK', 'My own lift', '1', '20', '10']] });
  old[7][1] = 'Pivot leg press';
  await saveGymPlan(d, date, old);
  const plan = await readGymPlan(d, date);
  assert.deepEqual(plan.values.slice(7).map(r => r[1]), ['Leg Press', 'My own lift']);
  // Later edits are written only while the stored plan is what they read.
  assert.equal(d.sqlite.prepare('SELECT values_json FROM gym_plans').get().values_json, JSON.stringify(plan.values));
  const again = await readGymPlan(d, date);
  assert.equal(renamedPlan(again.values), again.values);
  assert.equal(currentName('constructor'), 'constructor');
});

test('a saved workout is copied with the new names', () => {
  assert.equal(cleanTemplate({ sport: 'gym', name: 'A', exercises: [{ name: 'Low row', sets: 3, reps: '10' }] }).exercises[0].name, 'Seated Cable Row');
});

test('code that looks up saved sets by name asks for the old names too', () => {
  for (const file of ['strength-history.js', 'routes-gym.js']) assert.doesNotMatch(readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'), /strength_sets[^`"]*exercise=\?/, file);
});

test('a coach change stored before the renaming can still be confirmed and undone', async () => {
  const d = db(), date = '2026-12-22', env = { DB: d, USER_ID: 1 };
  await ensureGymPlans(d);
  const row = (name, n = '1') => ['WORK', name, n, '100', '8–12', '', '', '', 'FALSE', '', '', 'FALSE', '', '', ''];
  const withOld = names => { const v = planValues({ date, planName: 'Legs', rows: names.map(() => row('Leg Press')) }); names.forEach((n, i) => { v[7 + i][1] = n; }); return v; };
  const before = withOld(['Pivot leg press', 'Low row', 'Hack Squat']);
  // The card: made from the old plan, kept in the inbox as text, confirmed after the release.
  const action = JSON.stringify(prepareGymRemove({ values: before }, 'Leg Press', 'x')).replaceAll('Leg Press', 'Pivot leg press');
  assert.match(action, /Pivot leg press/);
  await saveGymPlan(d, date, before);
  const after = applyGymChange((await readGymPlan(d, date)).values, parseRenamed(action));
  assert.deepEqual(after.slice(7).map(r => r[1]), ['Seated Cable Row', 'Hack Squat']);
  // The undo: both plans stored under the old names, the day opened since.
  const token = await rememberChange(env, { kind: 'gym_plan', date, before, after: withOld(['Low row', 'Hack Squat']) });
  await saveGymPlan(d, date, withOld(['Low row', 'Hack Squat']));
  await readGymPlan(d, date);
  const back = await undoActivityChange(env, token);
  assert.deepEqual(back.values.slice(7).map(r => r[1]), ['Leg Press', 'Seated Cable Row', 'Hack Squat']);
  assert.deepEqual((await readGymPlan(d, date)).values, back.values);
});

test('a stored proposal is renamed only where it names an exercise', () => {
  const action = { workoutName: 'Dips', eventSnapshot: { name: 'Dips' }, fromExercise: 'Dips', sourceSnapshot: [['WORK', 'Dips', '1', '', '8', '', '', '', 'FALSE', 'Dips']] };
  assert.deepEqual(parseRenamed(JSON.stringify(action)), { ...action, fromExercise: 'Dip', sourceSnapshot: [['WORK', 'Dip', '1', '', '8', '', '', '', 'FALSE', 'Dips']] });
});

test('a long list of exercises still finds the older sets of every one', async () => {
  const names = Object.values(RENAMED_EXERCISES).filter((n, i, all) => all.indexOf(n) === i).slice(0, 80), asked = [];
  const d = { userId: 1, prepare: () => ({ bind: (...v) => { assert.ok(v.length <= 100); asked.push(...v); return { all: async () => ({ results: [] }) }; } }) };
  await withHistoryOf(d, Array.from({ length: 500 }, () => ({ workout_date: '2026-12-01' })), names);
  for (const n of names) for (const stored of storedNames(n)) assert.ok(asked.includes(stored), stored);
});

test('removing a note removes only that exercise\'s note', async () => {
  const d = db();
  await saveExerciseNote(d, { exercise: 'Barbell Overhead Press', note: 'rack 4' }); await saveExerciseNote(d, { exercise: 'Overhead Press', note: 'mine' });
  await saveExerciseNote(d, { exercise: 'Overhead Press', note: '' });
  assert.deepEqual(await exerciseNotes(d), { 'Barbell Overhead Press': 'rack 4' });
});
