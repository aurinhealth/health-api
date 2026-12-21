import test from 'node:test';
import assert from 'node:assert/strict';
import { warmupFor, stretchingFor, routinesFor, routineMoves } from '../src/stretching.js';
import { withLang } from '../src/lang.js';
import { gymAlternatives } from '../src/gym-catalog.js';
import { METAGYM_KUTNA_HORA } from '../src/gym-equipment.js';
import { fitsEquipment, generateStrengthPlan } from '../src/strength-generator.js';

const muscle = name => name;
const rows = (...parts) => parts.map(m => ['WORK', m]);
const stations = ['resistance_bands'];
const press = 'band_single_arm_overhead_press';
const ids = r => r.items.map(i => i.id);
const upper = rows('chest', 'shoulders', 'triceps');

test('upper days use a long band, including both sides of the opposite-foot press', () => {
  const seen = new Set();
  for (let d = 1; d <= 30; d++) {
    const date = '2026-12-' + String(d).padStart(2, '0');
    const { warmup } = routinesFor(upper, muscle, { stations }, 60, { date, sport: 'cycling' });
    const moves = ids(warmup);
    assert.ok(moves.some(id => id.startsWith('band_')));
    assert.equal(new Set(moves).size, 3);
    assert.equal(warmup.seconds, warmup.items.reduce((s, i) => s + (i.seconds + 5) * (i.sides ? 2 : 1) * i.rounds, 0));
    moves.forEach(id => seen.add(id));
  }
  for (const id of [press, 'band_external_rotation', 'band_pull_apart']) assert.ok(seen.has(id), id);
  const move = withLang('en', () => routineMoves().warmup.find(m => m.id === press));
  assert.deepEqual(move.needs, stations);
  assert.equal(move.sides, true);
  assert.match(move.name, /press/i);
});

test('bands require the right equipment and respect restrictions even for long routines', () => {
  for (const available of [[], ['mini_band'], undefined]) {
    const r = warmupFor(upper, muscle, { stations: available, minutes: 15 });
    assert.ok(r.items.length && !ids(r).some(id => id.startsWith('band_') || id === 'stick_pass_through'));
  }
  for (const area of ['shoulder', 'arm']) {
    const r = warmupFor(upper, muscle, { stations, pain: [area], minutes: 15 });
    assert.ok(!ids(r).some(id => id.startsWith('band_')));
  }
  assert.ok(!ids(warmupFor(rows('quads'), muscle, { stations, minutes: 15 })).includes(press));
  assert.ok(!ids(stretchingFor(rows('calves'), muscle, { minutes: 10 })).includes('hip_flexor'));
  assert.ok(warmupFor(rows('forearms'), muscle).items.length);
});

test('a saved routine keeps its order and the press switches sides', () => {
  const items = [{ move: 'band_pull_apart' }, { move: press }, { move: 'band_external_rotation' }];
  const setup = { stations, warmupRoutine: 'mine', myRoutines: { warmup: [{ id: 'mine', name: 'Band', items }] } };
  const r = routinesFor(upper, muscle, setup).warmup;
  assert.deepEqual(ids(r), items.map(i => i.move));
  assert.equal(r.items[1].sides, true);
  assert.match(r.items[1].steps.join(' '), /lev.*prav/);
});

test('a pull-up bar outside the default gym unlocks pull-up swaps', () => {
  const fits = name => fitsEquipment(name, { equipment: 'custom', stations: ['pullup_bar'] });
  const result = gymAlternatives('Pull-up', [], [], {}, fits);
  assert.ok(result.some(a => a.name === 'Chin-up'));
  assert.ok(result.every(a => fits(a.name)));
});

test('a long warm-up stays within budget, without stacking similar band pulls', () => {
  for (const minutes of [5, 10, 15]) {
    const r = warmupFor(upper, muscle, { stations, minutes });
    assert.ok(r.seconds <= minutes * 60);
    assert.ok(!ids(r).some(id => ['squat', 'bridge', 'hip_circles'].includes(id)));
    assert.ok(ids(r).filter(id => ['band_pull_apart', 'band_overhead_pull_apart', 'band_face_pull'].includes(id)).length <= 1);
  }
  const r = routinesFor(upper, muscle, {
    warmupRoutine: 'press', myRoutines: { warmup: [{ id: 'press', name: 'Press', items: [{ move: press }] }] }
  }).warmup;
  assert.equal(r.seconds, 50);
});

test('the automatic quad stretch uses a bench only where available', () => {
  const legs = rows('quads');
  assert.ok(ids(stretchingFor(legs, muscle, { stations: [] })).includes('quad_side'));
  assert.ok(ids(stretchingFor(legs, muscle, { stations: ['adjustable_bench'] })).includes('quad'));
  assert.ok(!ids(stretchingFor(legs, muscle, { pain: ['knee'] })).some(id => id.startsWith('quad')));
});

test('mixed days also avoid three similar pulls', () => {
  const r = warmupFor(rows('quads', 'hamstrings', 'back', 'rear_delts'), muscle, { stations, minutes: 15 });
  assert.equal(ids(r).filter(id => ['band_pull_apart', 'band_overhead_pull_apart', 'band_face_pull'].includes(id)).length, 1);
});

test('the time budget accounts for changed drills after trimming the lift', () => {
  const trainingSetup = { equipment: 'custom', stations: [...Object.keys(METAGYM_KUTNA_HORA.stations), ...stations], cardio: 'none' };
  const context = { date: '2026-12-15', strength: { recentCompletedSets: [] }, cycling: { recentActivities: [], plannedWorkouts: [] }, profile: { mainSport: 'cycling' }, recovery: {}, trainingSetup };
  const plan = generateStrengthPlan(context, { durationMinutes: 90, focus: 'upper' });
  assert.ok(plan.timing.sessionMinutes <= 90);
});
